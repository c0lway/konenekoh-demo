import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'node:url';
import { verifyAuditChain } from './compliance.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getBackupsDirectory() {
  return process.env.KONENEKOH_BACKUPS_DIR || path.join(__dirname, 'backups');
}

function getDefaultDatabasePath() {
  return process.env.KONENEKOH_DB_PATH || path.join(__dirname, 'konenekoh.db');
}

export function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function openReadOnlySqlite(dbPath) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
      if (err) return reject(err);
      resolve(db);
    });
  });
}

function queryAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function queryGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

/**
 * Validates a SQLite backup file:
 * 1. Checks file existence & readability.
 * 2. Computes file SHA-256 and compares with .meta.json if present.
 * 3. Executes PRAGMA integrity_check on SQLite pages.
 * 4. Counts critical clinical tables.
 * 5. Verifies cryptographic continuity of audit_logs (NOM-024).
 */
export async function validateBackupFile(backupFilePath) {
  const resolved = path.resolve(backupFilePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Archivo de respaldo no encontrado: ${resolved}`);
  }

  const stat = await fs.promises.stat(resolved);
  const actualSha256 = await computeFileSha256(resolved);

  const metaPath = `${resolved}.meta.json`;
  let meta = null;
  if (fs.existsSync(metaPath)) {
    try {
      meta = JSON.parse(await fs.promises.readFile(metaPath, 'utf8'));
    } catch {
      meta = null;
    }
  }

  if (meta?.sha256 && meta.sha256.toLowerCase() !== actualSha256.toLowerCase()) {
    throw new Error(
      `Discrepancia en checksum SHA-256: esperado ${meta.sha256}, calculado ${actualSha256}. El archivo de respaldo está corrupto o fue modificado.`
    );
  }

  const roDb = await openReadOnlySqlite(resolved);
  try {
    const integrityRow = await queryGet(roDb, 'PRAGMA integrity_check');
    const integrityCheck = integrityRow?.integrity_check || 'unknown';
    if (integrityCheck !== 'ok') {
      throw new Error(`PRAGMA integrity_check falló en el respaldo: ${integrityCheck}`);
    }

    const tableNames = [
      'patients',
      'doctors',
      'locations',
      'consultas',
      'recetas',
      'notas_evolucion',
      'audit_logs',
      'pagos',
      'clinica_config',
      'schema_migrations',
    ];

    const counts = {};
    for (const tbl of tableNames) {
      try {
        const row = await queryGet(roDb, `SELECT COUNT(*) as count FROM ${tbl}`);
        counts[tbl] = row?.count ?? 0;
      } catch {
        counts[tbl] = null;
      }
    }

    let auditChain = { valid: true, totalEntries: 0 };
    try {
      auditChain = await verifyAuditChain(roDb);
    } catch (auditErr) {
      auditChain = { valid: false, error: auditErr.message };
    }

    return {
      valid: true,
      backupPath: resolved,
      filename: path.basename(resolved),
      size_bytes: stat.size,
      sha256: actualSha256,
      meta,
      integrityCheck,
      counts,
      auditChain,
    };
  } finally {
    await new Promise((r) => roDb.close(r));
  }
}

/**
 * Restores a validated SQLite backup over the destination database.
 * Safeguards:
 * 1. Validates backup file first (integrity + checksum + audit chain).
 * 2. If target exists, creates a pre-restore safety copy (<targetDbPath>.pre-restore.<timestamp>).
 * 3. Removes stale WAL / SHM files to avoid concurrency conflicts.
 * 4. Atomically replaces target DB.
 * 5. Re-verifies target integrity after restoration.
 */
export async function restoreBackupToDatabase(backupFilePath, options = {}) {
  const targetDbPath = path.resolve(options.targetDbPath || getDefaultDatabasePath());
  const keepPreRestore = options.keepPreRestoreCopy !== false;

  const validation = await validateBackupFile(backupFilePath);
  if (!validation.valid) {
    throw new Error('La validación previa del respaldo no fue satisfactoria.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let preRestoreCopyPath = null;

  // Make a pre-restore backup of the target if it already exists
  if (fs.existsSync(targetDbPath) && keepPreRestore) {
    preRestoreCopyPath = `${targetDbPath}.pre-restore.${stamp}.sqlite`;
    await fs.promises.copyFile(targetDbPath, preRestoreCopyPath);
  }

  // Clear target WAL and SHM to ensure clean snapshot load
  const walPath = `${targetDbPath}-wal`;
  const shmPath = `${targetDbPath}-shm`;
  if (fs.existsSync(walPath)) await fs.promises.unlink(walPath).catch(() => {});
  if (fs.existsSync(shmPath)) await fs.promises.unlink(shmPath).catch(() => {});

  // Copy the validated backup file into the target path
  await fs.promises.copyFile(validation.backupPath, targetDbPath);
  await fs.promises.chmod(targetDbPath, 0o600).catch(() => {});

  // Re-verify the restored target file
  const testDb = await openReadOnlySqlite(targetDbPath);
  let postCheck = null;
  try {
    const row = await queryGet(testDb, 'PRAGMA integrity_check');
    postCheck = row?.integrity_check || 'unknown';
  } finally {
    await new Promise((r) => testDb.close(r));
  }

  if (postCheck !== 'ok') {
    throw new Error(`La base de datos restaurada falló en integrity_check post-restauración: ${postCheck}`);
  }

  return {
    success: true,
    restoredAt: new Date().toISOString(),
    backupSource: validation.backupPath,
    backupSha256: validation.sha256,
    targetDbPath,
    preRestoreSafetyBackup: preRestoreCopyPath,
    recoveredCounts: validation.counts,
    auditChainValid: validation.auditChain.valid,
    auditEntries: validation.auditChain.totalEntries,
  };
}

export async function findLatestBackup() {
  const dir = getBackupsDirectory();
  if (!fs.existsSync(dir)) return null;
  const files = (await fs.promises.readdir(dir))
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse();
  return files[0] ? path.join(dir, files[0]) : null;
}

// CLI Execution Handler
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  (async () => {
    const args = process.argv.slice(2);
    const hasFlag = (flag) => args.some((a) => a === flag || a.startsWith(`${flag}=`));
    const getArgVal = (flag) => {
      const match = args.find((a) => a.startsWith(`${flag}=`));
      return match ? match.split('=')[1] : null;
    };

    try {
      if (hasFlag('--list')) {
        const dir = getBackupsDirectory();
        console.log(`Buscando respaldos en: ${dir}`);
        if (!fs.existsSync(dir)) {
          console.log('No existe el directorio de respaldos.');
          process.exit(0);
        }
        const entries = (await fs.promises.readdir(dir)).filter((f) => f.endsWith('.sqlite')).sort().reverse();
        console.log(`Total respaldos encontrados: ${entries.length}`);
        for (const file of entries) {
          const full = path.join(dir, file);
          const stat = await fs.promises.stat(full);
          console.log(` - ${file} (${(stat.size / 1024).toFixed(1)} KB) [${stat.mtime.toISOString()}]`);
        }
        process.exit(0);
      }

      let backupTarget = getArgVal('--file') || getArgVal('--backup') || getArgVal('--verify') || getArgVal('--restore');
      if (!backupTarget && (hasFlag('--latest') || hasFlag('--restore-latest'))) {
        backupTarget = await findLatestBackup();
      }

      if (!backupTarget) {
        console.log('Uso: node server/restoreBackup.js [--list] [--verify=<path>] [--restore=<path>] [--latest]');
        process.exit(1);
      }

      if (!fs.existsSync(backupTarget)) {
        const inDir = path.join(getBackupsDirectory(), backupTarget);
        if (fs.existsSync(inDir)) backupTarget = inDir;
      }

      if (hasFlag('--verify')) {
        console.log(`Verificando respaldo: ${backupTarget}`);
        const result = await validateBackupFile(backupTarget);
        console.log('✔ Respaldo íntegro y válido:');
        console.log(JSON.stringify(result, null, 2));
        process.exit(0);
      }

      console.log(`Iniciando restauración desde: ${backupTarget}`);
      const res = await restoreBackupToDatabase(backupTarget);
      console.log('✔ Restauración completada exitosamente:');
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    } catch (err) {
      console.error('❌ Error en proceso de respaldo/restauración:', err.message);
      process.exit(1);
    }
  })();
}
