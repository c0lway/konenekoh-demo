import './loadEnv.js';

import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'node:url';
import { verifyAuditChain } from './compliance.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getEnv(key, defaultVal = '') {
  return process.env[key] || defaultVal;
}

async function runCheck() {
  console.log('\n============================================================');
  console.log('  KoneneKoh Smile Maker — Pre-flight Production Check');
  console.log('============================================================\n');

  let criticalFailures = 0;
  let warnings = 0;

  const pass = (msg) => console.log(`  [✔ PASS] ${msg}`);
  const warn = (msg) => {
    console.log(`  [⚠ WARN] ${msg}`);
    warnings++;
  };
  const fail = (msg) => {
    console.log(`  [✖ FAIL] ${msg}`);
    criticalFailures++;
  };

  // 1. Environment & Auth Secret
  const nodeEnv = getEnv('NODE_ENV', 'development');
  console.log(`Entorno detectado: ${nodeEnv}\n`);

  const authSecret = getEnv('KONENEKOH_AUTH_SECRET');
  if (!authSecret) {
    if (nodeEnv === 'production') {
      fail('KONENEKOH_AUTH_SECRET no está definido (Crítico en producción).');
    } else {
      warn('KONENEKOH_AUTH_SECRET no está definido; se usará secreto efímero de desarrollo.');
    }
  } else if (authSecret.length < 32) {
    warn(`KONENEKOH_AUTH_SECRET tiene solo ${authSecret.length} caracteres. Se recomiendan >= 32 caracteres criptográficos.`);
  } else {
    pass(`KONENEKOH_AUTH_SECRET configurado con longitud segura (${authSecret.length} caracteres).`);
  }

  // 2. License Secret
  const licenseSecret = getEnv('KONENEKOH_LICENSE_SECRET');
  if (!licenseSecret) {
    if (nodeEnv === 'production') {
      fail('KONENEKOH_LICENSE_SECRET no está definido. La validación de licencias fallará por seguridad en producción.');
    } else {
      warn('KONENEKOH_LICENSE_SECRET no está definido. Licencias operan con secreto fallback local.');
    }
  } else {
    pass('KONENEKOH_LICENSE_SECRET configurado.');
  }

  // 3. Webhooks & Transactional Email
  const stripeSecret = getEnv('STRIPE_WEBHOOK_SECRET');
  const mpSecret = getEnv('MERCADOPAGO_WEBHOOK_SECRET');
  if (stripeSecret) {
    pass('STRIPE_WEBHOOK_SECRET configurado (Firmas HMAC activas).');
  } else {
    warn('STRIPE_WEBHOOK_SECRET no definido. Webhooks de Stripe serán rechazados en producción.');
  }

  if (mpSecret) {
    pass('MERCADOPAGO_WEBHOOK_SECRET configurado (Firmas HMAC activas).');
  } else {
    warn('MERCADOPAGO_WEBHOOK_SECRET no definido. Webhooks de Mercado Pago serán rechazados.');
  }

  const resendKey = getEnv('RESEND_API_KEY');
  if (resendKey) {
    pass('RESEND_API_KEY configurado para despacho de presupuestos y estados de cuenta.');
  } else {
    warn('RESEND_API_KEY no definido. Los correos se registrarán en bitácora local (outbox) sin envío SMTP real.');
  }

  // 4. Directorios privados y permisos de escritura
  const backupsDir = getEnv('KONENEKOH_BACKUPS_DIR', path.join(__dirname, 'backups'));
  const uploadsDir = getEnv('KONENEKOH_UPLOADS_DIR', path.join(__dirname, 'uploads'));

  try {
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true, mode: 0o700 });
    fs.accessSync(backupsDir, fs.constants.W_OK);
    pass(`Directorio de respaldos accesible con permisos de escritura: ${backupsDir}`);
  } catch (err) {
    fail(`No se puede escribir en el directorio de respaldos (${backupsDir}): ${err.message}`);
  }

  try {
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o700 });
    fs.accessSync(uploadsDir, fs.constants.W_OK);
    pass(`Directorio de archivos clínicos accesible con permisos de escritura: ${uploadsDir}`);
  } catch (err) {
    fail(`No se puede escribir en el directorio de uploads (${uploadsDir}): ${err.message}`);
  }

  // 5. Integridad de la Base de Datos SQLite
  const dbPath = getEnv('KONENEKOH_DB_PATH', path.join(__dirname, 'konenekoh.db'));
  if (!fs.existsSync(dbPath)) {
    warn(`Base de datos SQLite aún no creada en: ${dbPath} (se inicializará al arrancar).`);
  } else {
    try {
      const db = await new Promise((resolve, reject) => {
        const conn = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
          if (err) return reject(err);
          resolve(conn);
        });
      });

      const integrity = await new Promise((resolve) => {
        db.get('PRAGMA integrity_check', (err, row) => {
          resolve(row?.integrity_check || err?.message);
        });
      });

      if (integrity === 'ok') {
        pass(`Integridad física de páginas SQLite verificada (PRAGMA integrity_check = ok).`);
      } else {
        fail(`Falla en integridad física de SQLite: ${integrity}`);
      }

      // Migrations check
      const migrations = await new Promise((resolve) => {
        db.all('SELECT version, name FROM schema_migrations ORDER BY version ASC', (err, rows) => {
          resolve(err ? [] : rows);
        });
      });

      if (migrations.length >= 5) {
        pass(`Migraciones de esquema al día (v${migrations[migrations.length - 1].version}: ${migrations.map(m => m.name).join(', ')}).`);
      } else {
        warn(`Se encontraron ${migrations.length} migraciones aplicadas (esperadas: 5).`);
      }

      // Audit Chain check
      const auditResult = await verifyAuditChain(db);
      if (auditResult.valid) {
        pass(`Cadena criptográfica de bitácora NOM-024 verificada (${auditResult.totalEntries} registros continuos, sin rupturas).`);
      } else {
        fail(`Ruptura en la cadena de auditoría SHA-256 en registro ID #${auditResult.brokenAtId}.`);
      }

      await new Promise((r) => db.close(r));
    } catch (dbErr) {
      fail(`Error al verificar la base de datos: ${dbErr.message}`);
    }
  }

  console.log('\n------------------------------------------------------------');
  console.log(`Resumen: ${criticalFailures === 0 ? 'LISTO PARA PRODUCCIÓN' : 'ACCIÓN REQUERIDA'}`);
  console.log(`Fallas críticas: ${criticalFailures} | Advertencias: ${warnings}`);
  console.log('------------------------------------------------------------\n');

  process.exit(criticalFailures > 0 ? 1 : 0);
}

runCheck().catch((err) => {
  console.error('Fatal pre-flight error:', err);
  process.exit(1);
});
