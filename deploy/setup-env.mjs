import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('100.')) {
        return net.address;
      }
    }
  }
  return null;
}

function getTailscaleOrigins(port) {
  const origins = [];
  const candidates = process.platform === 'win32'
    ? ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe']
    : ['tailscale', '/usr/local/bin/tailscale'];

  for (const bin of candidates) {
    try {
      const raw = execSync(`"${bin}" status --json`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const parsed = JSON.parse(raw);
      const ipv4 = (parsed.TailscaleIPs || []).find((ip) => !ip.includes(':'));
      const dns = (parsed.Self?.DNSName || '').replace(/\.$/, '');
      if (ipv4) origins.push(`http://${ipv4}:${port}`);
      if (dns) {
        origins.push(`https://${dns}`);
        origins.push(`http://${dns}:${port}`);
      }
      break;
    } catch {
      // ignore if tailscale not running yet
    }
  }
  return origins;
}

const force = process.argv.includes('--force');

if (fs.existsSync(ENV_PATH) && !force) {
  const existing = fs.readFileSync(ENV_PATH, 'utf8');
  // Repair placeholder or port 5173 if present
  let updated = existing;
  let changed = false;

  if (existing.includes('GENERA_AQUI_UNA_CLAVE') || !existing.includes('KONENEKOH_AUTH_SECRET=')) {
    const secret = crypto.randomBytes(32).toString('hex');
    if (existing.includes('KONENEKOH_AUTH_SECRET=')) {
      updated = updated.replace(/KONENEKOH_AUTH_SECRET=.*/g, `KONENEKOH_AUTH_SECRET=${secret}`);
    } else {
      updated += `\nKONENEKOH_AUTH_SECRET=${secret}\n`;
    }
    changed = true;
  }

  if (existing.includes('REEMPLAZAR_CON_SECRETO_DE_LICENCIA') || !existing.includes('KONENEKOH_LICENSE_SECRET=')) {
    const licSecret = crypto.randomBytes(24).toString('hex');
    if (existing.includes('KONENEKOH_LICENSE_SECRET=')) {
      updated = updated.replace(/KONENEKOH_LICENSE_SECRET=.*/g, `KONENEKOH_LICENSE_SECRET=${licSecret}`);
    } else {
      updated += `KONENEKOH_LICENSE_SECRET=${licSecret}\n`;
    }
    changed = true;
  }

  if (!existing.includes('UPDATE_FEED_ESTABLE_URL=')) {
    updated += `\n# Canal y Repositorio de Actualizaciones Remotas\nUPDATE_CHANNEL=estable\nUPDATE_FEED_ESTABLE_URL=https://github.com/c0lway/konenekoh-demo/releases/latest/download/manifest.json\nUPDATE_FEED_PRUEBAS_URL=http://100.119.116.126:5050/updates/pruebas/manifest.json\n`;
    changed = true;
  }

  if (existing.includes('5173')) {
    updated = updated
      .replace(/http:\/\/localhost:5173/g, 'http://localhost:5001')
      .replace(/http:\/\/127\.0\.0\.1:5173/g, 'http://127.0.0.1:5001');
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(ENV_PATH, updated, { mode: 0o600 });
    console.log('✔ Archivo .env existente reparado (clave segura y puerto 5001).');
  } else {
    console.log('✔ Archivo .env ya existe y está configurado correctamente.');
  }
  process.exit(0);
}

const port = '5001';
const authSecret = crypto.randomBytes(32).toString('hex');
const licenseSecret = crypto.randomBytes(24).toString('hex');
const origins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
const lanIp = getLanIp();
if (lanIp) origins.push(`http://${lanIp}:${port}`);
for (const tsOrigin of getTailscaleOrigins(port)) {
  if (!origins.includes(tsOrigin)) origins.push(tsOrigin);
}

const envContent = `# ============================================================================
# KoneneKoh Smile Maker — Configuración de Producción Generada para Este Equipo
# ============================================================================

NODE_ENV=production
PORT=${port}

# Clave criptográfica única de este equipo (64 caracteres hex)
KONENEKOH_AUTH_SECRET=${authSecret}
KONENEKOH_LICENSE_SECRET=${licenseSecret}
KONENEKOH_TOKEN_TTL_MS=43200000

# Políticas de respaldo automático SQLite
BACKUP_INTERVAL_HOURS=24
BACKUP_RETENTION_COUNT=14

# Orígenes permitidos y URL base en puerto ${port}
DOMAIN=localhost
APP_BASE_URL=http://localhost:${port}
ALLOWED_ORIGINS=${origins.join(',')}

# Pasarelas y Correo (Opcionales)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
MERCADOPAGO_ACCESS_TOKEN=
MERCADOPAGO_WEBHOOK_SECRET=
RESEND_API_KEY=
MAIL_FROM="KoneneKoh Dental <no-reply@konenekoh.com>"

# Canal y Repositorio de Actualizaciones Remotas (.kkupdate firmado con Ed25519)
UPDATE_CHANNEL=estable
UPDATE_FEED_ESTABLE_URL=https://github.com/c0lway/konenekoh-demo/releases/latest/download/manifest.json
UPDATE_FEED_PRUEBAS_URL=http://100.119.116.126:5050/updates/pruebas/manifest.json
`;

fs.writeFileSync(ENV_PATH, envContent, { mode: 0o600 });
console.log(`✔ Archivo .env generado en ${ENV_PATH} con clave única de 64 caracteres y puerto ${port}.`);
