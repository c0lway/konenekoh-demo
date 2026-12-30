import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKUPS_DIR = process.env.KONENEKOH_BACKUPS_DIR
  ? path.resolve(process.env.KONENEKOH_BACKUPS_DIR)
  : path.resolve(__dirname, 'backups');
export const UPLOADS_DIR = process.env.KONENEKOH_UPLOADS_DIR
  ? path.resolve(process.env.KONENEKOH_UPLOADS_DIR)
  : path.resolve(__dirname, 'uploads');

const NOTE_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_CLINICAL_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB (anexos clínicos, radiografías, consentimientos)
const MAX_BRAND_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB (logotipos y foto de perfil)

function getMaxUploadBytes(categoria) {
  const cat = String(categoria || 'general').trim().toLowerCase();
  if (cat === 'clinica_logo' || cat === 'paciente_foto') {
    return MAX_BRAND_UPLOAD_BYTES;
  }
  return MAX_CLINICAL_UPLOAD_BYTES;
}

const ALLOWED_UPLOAD_TYPES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['application/pdf', 'pdf'],
]);

function ensurePrivateDirectories() {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
  }
}

ensurePrivateDirectories();

// --- NOM-004 / NOM-024: INTEGRIDAD Y SELLADO DE NOTAS CLÍNICAS ---

/**
 * Computes a deterministic SHA-256 seal over the immutable clinical content of an evolution note.
 */
export function computeNoteIntegrityHash(note) {
  const canonicalPayload = JSON.stringify({
    patient_id: Number(note.patient_id),
    doctor_id: note.doctor_id ? Number(note.doctor_id) : null,
    doctor_nombre: String(note.doctor_nombre || ''),
    doctor_cedula: String(note.doctor_cedula || ''),
    location_id: note.location_id ? Number(note.location_id) : 1,
    fecha: String(note.fecha || ''),
    motivo_atencion: String(note.motivo_atencion || ''),
    exploracion_clinica: String(note.exploracion_clinica || ''),
    diagnostico: String(note.diagnostico || ''),
    nota: String(note.nota || ''),
    plan_tratamiento: String(note.plan_tratamiento || ''),
    signos_vitales: String(note.signos_vitales || ''),
    created_at: String(note.created_at || ''),
  });
  return crypto.createHash('sha256').update(canonicalPayload).digest('hex');
}

function parseSqlTimestampMs(ts) {
  if (!ts) return NaN;
  const iso = String(ts).includes('T') ? String(ts) : `${String(ts).replace(' ', 'T')}Z`;
  return Date.parse(iso);
}

/**
 * Returns remaining hours inside the 24h clinical edit window (0 if locked/sealed).
 */
export function getNoteEditHoursRemaining(note) {
  if (!note) return 0;
  if (Number(note.sellada) === 1 || note.estatus === 'ANULADA') return 0;
  const createdMs = parseSqlTimestampMs(note.created_at);
  if (!Number.isFinite(createdMs)) return 24;
  const remainingMs = createdMs + NOTE_EDIT_WINDOW_MS - Date.now();
  return remainingMs > 0 ? Math.max(0.1, Math.round((remainingMs / (60 * 60 * 1000)) * 10) / 10) : 0;
}

export function isNoteLocked(note) {
  if (!note) return true;
  if (Number(note.sellada) === 1 || note.estatus === 'ANULADA') return true;
  const createdMs = parseSqlTimestampMs(note.created_at);
  if (!Number.isFinite(createdMs)) return false;
  return Date.now() - createdMs >= NOTE_EDIT_WINDOW_MS;
}

/**
 * Automatically seals active evolution notes older than 24 hours per NOM-004-SSA3-2012.
 */
export function sealExpiredNotes(db, patientId = null) {
  return new Promise((resolve) => {
    const params = [];
    let sql = `SELECT * FROM notas_evolucion WHERE sellada = 0 AND estatus = 'ACTIVA'`;
    if (patientId !== null && patientId !== undefined) {
      sql += ' AND patient_id = ?';
      params.push(Number(patientId));
    }

    db.all(sql, params, (err, rows) => {
      if (err || !rows || rows.length === 0) return resolve(0);
      const expired = rows.filter((r) => isNoteLocked(r));
      if (expired.length === 0) return resolve(0);

      const nowIso = new Date().toISOString();
      let pending = expired.length;
      let sealedCount = 0;

      expired.forEach((row) => {
        const integrityHash = row.hash_integridad || computeNoteIntegrityHash(row);
        db.run(
          `UPDATE notas_evolucion SET sellada = 1, sellada_en = COALESCE(sellada_en, ?), hash_integridad = ? WHERE id = ? AND sellada = 0`,
          [nowIso, integrityHash, row.id],
          (updErr) => {
            if (!updErr) sealedCount += 1;
            pending -= 1;
            if (pending === 0) resolve(sealedCount);
          }
        );
      });
    });
  });
}

// --- BITÁCORA DE AUDITORÍA INMUTABLE (HASH-CHAINED NOM-024) ---

let auditWriteChain = Promise.resolve();

export function getRequestAuditContext(req) {
  if (!req) {
    return { user_id: null, username: 'SYSTEM', rol: 'system', ip_address: '127.0.0.1', user_agent: 'scheduler' };
  }
  const forwarded = req.headers?.['x-forwarded-for'];
  const rawIp = typeof forwarded === 'string' && forwarded.length > 0
    ? forwarded.split(',')[0].trim()
    : req.ip || req.socket?.remoteAddress || 'unknown';
  const actor = req.user || {};
  return {
    user_id: actor.id || null,
    username: actor.username || req._auditUsername || 'ANONIMO',
    rol: actor.rol || 'public',
    ip_address: String(rawIp).replace('::ffff:', ''),
    user_agent: String(req.headers?.['user-agent'] || '').slice(0, 200),
  };
}

function computeAuditEntryHash({ prev_hash, created_at, user_id, username, rol, accion, recurso, recurso_id, patient_id, detalles }) {
  const payload = JSON.stringify({
    prev_hash: prev_hash || 'GENESIS',
    created_at,
    user_id: user_id ?? null,
    username: username || '',
    rol: rol || '',
    accion,
    recurso,
    recurso_id: recurso_id !== undefined && recurso_id !== null ? String(recurso_id) : null,
    patient_id: patient_id ? Number(patient_id) : null,
    detalles: detalles || null,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Appends a tamper-evident, hash-chained entry to audit_logs.
 */
export function logAudit(db, reqOrActor, entry) {
  const actor = reqOrActor && reqOrActor.headers ? getRequestAuditContext(reqOrActor) : {
    user_id: reqOrActor?.user_id ?? null,
    username: reqOrActor?.username || 'SYSTEM',
    rol: reqOrActor?.rol || 'system',
    ip_address: reqOrActor?.ip_address || '127.0.0.1',
    user_agent: reqOrActor?.user_agent || 'system',
  };

  const task = auditWriteChain.then(() => new Promise((resolve) => {
    const createdAt = new Date().toISOString();
    const detallesStr = entry.detalles === undefined || entry.detalles === null
      ? null
      : (typeof entry.detalles === 'string' ? entry.detalles : JSON.stringify(entry.detalles));
    const recursoIdStr = entry.recurso_id !== undefined && entry.recurso_id !== null ? String(entry.recurso_id) : null;
    const patientIdNum = entry.patient_id ? Number(entry.patient_id) : null;

    db.get('SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1', (errLast, lastRow) => {
      if (errLast) return resolve(null);
      const prevHash = lastRow?.entry_hash || 'GENESIS';
      const entryHash = computeAuditEntryHash({
        prev_hash: prevHash,
        created_at: createdAt,
        user_id: actor.user_id,
        username: actor.username,
        rol: actor.rol,
        accion: entry.accion,
        recurso: entry.recurso,
        recurso_id: recursoIdStr,
        patient_id: patientIdNum,
        detalles: detallesStr,
      });

      db.run(
        `
        INSERT INTO audit_logs (
          user_id, username, rol, accion, recurso, recurso_id, patient_id,
          ip_address, user_agent, detalles, prev_hash, entry_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          actor.user_id,
          actor.username,
          actor.rol,
          entry.accion,
          entry.recurso,
          recursoIdStr,
          patientIdNum,
          actor.ip_address,
          actor.user_agent,
          detallesStr,
          prevHash,
          entryHash,
          createdAt,
        ],
        function(insErr) {
          if (insErr) {
            console.error('Audit log insert failed:', insErr.message);
            return resolve(null);
          }
          resolve({ id: this.lastID, entry_hash: entryHash });
        }
      );
    });
  }));

  auditWriteChain = task.catch(() => null);
  return task;
}

/**
 * Verifies cryptographic continuity of every record in audit_logs.
 */
export function verifyAuditChain(db) {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM audit_logs ORDER BY id ASC', (err, rows) => {
      if (err) return reject(err);
      if (!rows || rows.length === 0) {
        return resolve({ valid: true, totalEntries: 0, brokenAtId: null, lastHash: 'GENESIS' });
      }

      let expectedPrevHash = 'GENESIS';
      for (const row of rows) {
        if ((row.prev_hash || 'GENESIS') !== expectedPrevHash) {
          return resolve({
            valid: false,
            totalEntries: rows.length,
            brokenAtId: row.id,
            reason: `prev_hash no coincide en registro #${row.id}`,
            lastHash: expectedPrevHash,
          });
        }
        const recomputed = computeAuditEntryHash({
          prev_hash: row.prev_hash,
          created_at: row.created_at,
          user_id: row.user_id,
          username: row.username,
          rol: row.rol,
          accion: row.accion,
          recurso: row.recurso,
          recurso_id: row.recurso_id,
          patient_id: row.patient_id,
          detalles: row.detalles,
        });
        if (recomputed !== row.entry_hash) {
          return resolve({
            valid: false,
            totalEntries: rows.length,
            brokenAtId: row.id,
            reason: `Alteración detectada en hash del registro #${row.id}`,
            lastHash: row.entry_hash,
          });
        }
        expectedPrevHash = row.entry_hash;
      }

      resolve({
        valid: true,
        totalEntries: rows.length,
        brokenAtId: null,
        lastHash: expectedPrevHash,
      });
    });
  });
}

// --- ALMACENAMIENTO SEGURO DE ARCHIVOS E IMÁGENES ---

function matchesMagicBytes(buffer, ext) {
  if (!buffer || buffer.length < 4) return false;
  if (ext === 'png') {
    return buffer.length >= 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === 'webp') {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === 'pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export async function saveClinicalUpload({ fileName, mimeType, dataBase64, categoria = 'general' }) {
  ensurePrivateDirectories();
  const normalizedMime = String(mimeType || '').toLowerCase().trim();
  const ext = ALLOWED_UPLOAD_TYPES.get(normalizedMime);
  if (!ext) {
    throw new Error('Tipo de archivo no permitido. Solo PNG, JPG, WEBP o PDF.');
  }
  if (!dataBase64 || typeof dataBase64 !== 'string') {
    throw new Error('Contenido del archivo requerido en Base64.');
  }

  const base64Body = dataBase64.includes(',') ? dataBase64.split(',').pop() : dataBase64;
  const buffer = Buffer.from(base64Body, 'base64');

  if (!buffer.length) {
    throw new Error('Archivo vacío o codificación Base64 inválida.');
  }
  const maxBytes = getMaxUploadBytes(categoria);
  const maxMb = Math.round(maxBytes / (1024 * 1024));
  if (buffer.length > maxBytes) {
    throw new Error(`El archivo excede el límite máximo permitido de ${maxMb} MB.`);
  }
  if (!matchesMagicBytes(buffer, ext)) {
    throw new Error('La firma binaria del archivo no coincide con el tipo MIME declarado.');
  }

  const safeCategoria = String(categoria || 'general').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'general';
  const storedName = `${safeCategoria}-${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const targetPath = path.join(UPLOADS_DIR, storedName);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  await fs.promises.writeFile(targetPath, buffer, { mode: 0o600 });

  return {
    stored_name: storedName,
    original_name: path.basename(String(fileName || `archivo.${ext}`)).slice(0, 140),
    mime_type: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
    size_bytes: buffer.length,
    sha256,
    categoria: safeCategoria,
  };
}

export function resolveClinicalUploadPath(storedName) {
  const safeName = path.basename(String(storedName || ''));
  if (!safeName || !/^[a-z0-9._-]+$/i.test(safeName)) return null;
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

// --- RESPALDOS AUTOMÁTICOS Y VERIFICADOS DE SQLITE (VACUUM INTO + RETENCIÓN) ---

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function getRetentionCount() {
  const parsed = Number(process.env.BACKUP_RETENTION_COUNT);
  return Number.isFinite(parsed) && parsed >= 2 ? Math.floor(parsed) : 14;
}

function getBackupIntervalMs() {
  const parsedHours = Number(process.env.BACKUP_INTERVAL_HOURS);
  const hours = Number.isFinite(parsedHours) && parsedHours >= 1 ? parsedHours : 24;
  return hours * 60 * 60 * 1000;
}

export async function pruneOldBackups() {
  ensurePrivateDirectories();
  const maxKeep = getRetentionCount();
  const entries = await fs.promises.readdir(BACKUPS_DIR);
  const sqliteFiles = entries
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse();

  const toDelete = sqliteFiles.slice(maxKeep);
  for (const file of toDelete) {
    const dbFile = path.join(BACKUPS_DIR, file);
    const metaFile = `${dbFile}.meta.json`;
    await fs.promises.unlink(dbFile).catch(() => {});
    await fs.promises.unlink(metaFile).catch(() => {});
  }
}

export function createSqliteBackup(db, reason = 'manual') {
  ensurePrivateDirectories();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `konenekoh_backup_${stamp}.sqlite`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  return new Promise((resolve, reject) => {
    // VACUUM INTO creates an atomic, self-contained SQLite copy safe under WAL concurrency.
    const escapedPath = targetPath.replace(/'/g, "''");
    db.run(`VACUUM INTO '${escapedPath}'`, async (err) => {
      if (err) return reject(err);
      try {
        const stat = await fs.promises.stat(targetPath);
        const sha256 = await computeFileSha256(targetPath);
        const meta = {
          filename,
          reason,
          created_at: new Date().toISOString(),
          size_bytes: stat.size,
          sha256,
        };
        await fs.promises.writeFile(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), { mode: 0o600 });
        await pruneOldBackups();
        resolve(meta);
      } catch (metaErr) {
        reject(metaErr);
      }
    });
  });
}

export async function listBackups() {
  ensurePrivateDirectories();
  const entries = await fs.promises.readdir(BACKUPS_DIR);
  const sqliteFiles = entries.filter((f) => f.endsWith('.sqlite')).sort().reverse();

  const results = [];
  for (const file of sqliteFiles) {
    const fullPath = path.join(BACKUPS_DIR, file);
    const metaPath = `${fullPath}.meta.json`;
    try {
      const stat = await fs.promises.stat(fullPath);
      let meta = null;
      if (fs.existsSync(metaPath)) {
        const raw = await fs.promises.readFile(metaPath, 'utf8');
        meta = JSON.parse(raw);
      }
      results.push({
        filename: file,
        reason: meta?.reason || 'automatico',
        created_at: meta?.created_at || stat.birthtime.toISOString(),
        size_bytes: stat.size,
        sha256: meta?.sha256 || null,
      });
    } catch {
      // skip unreadable file
    }
  }
  return results;
}

export function getBackupFilePath(filename) {
  const safeName = path.basename(String(filename || ''));
  if (!safeName || !/^konenekoh_backup_[a-zA-Z0-9_-]+\.sqlite$/.test(safeName)) {
    return null;
  }
  const resolved = path.resolve(BACKUPS_DIR, safeName);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

export function startBackupScheduler(db) {
  const intervalMs = getBackupIntervalMs();

  const runIfDue = async () => {
    try {
      const existing = await listBackups();
      const latestMs = existing[0] ? Date.parse(existing[0].created_at) : 0;
      if (!latestMs || Date.now() - latestMs >= intervalMs) {
        const meta = await createSqliteBackup(db, 'automatico');
        await logAudit(db, null, {
          accion: 'BACKUP_AUTO',
          recurso: 'backup',
          recurso_id: meta.filename,
          detalles: { size_bytes: meta.size_bytes, sha256: meta.sha256 },
        });
      }
    } catch (err) {
      console.error('Error en respaldo automático de SQLite:', err.message);
    }
  };

  // Defer initial check slightly so DB init/migrations finish cleanly first
  const startupTimer = setTimeout(runIfDue, 4000);
  if (startupTimer.unref) startupTimer.unref();

  const periodicTimer = setInterval(runIfDue, intervalMs);
  if (periodicTimer.unref) periodicTimer.unref();

  return {
    intervalHours: intervalMs / (60 * 60 * 1000),
    retentionCount: getRetentionCount(),
  };
}
