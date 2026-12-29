#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const KEYS_DIR = path.join(ROOT_DIR, 'keys');
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, 'konenekoh-license-private.pem');
const PUBLIC_KEY_PATH = path.join(ROOT_DIR, 'server', 'license-public.pem');
const LEDGER_PATH = path.join(KEYS_DIR, 'clientes-licencias.json');

function ensureKeypair() {
  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(PRIVATE_KEY_PATH) || !fs.existsSync(PUBLIC_KEY_PATH)) {
    console.log('No se encontró el par de llaves Ed25519; generando uno nuevo...');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    fs.writeFileSync(PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });
    fs.writeFileSync(PUBLIC_KEY_PATH, publicKey, { mode: 0o644 });
    console.log(`✔ Llave privada guardada en: ${PRIVATE_KEY_PATH}`);
    console.log(`✔ Llave pública guardada en: ${PUBLIC_KEY_PATH}`);
  }
  return {
    privateKeyPem: fs.readFileSync(PRIVATE_KEY_PATH, 'utf8'),
    publicKeyPem: fs.readFileSync(PUBLIC_KEY_PATH, 'utf8'),
  };
}

function calculateFutureDate(daysToAdd) {
  const d = new Date();
  d.setDate(d.getDate() + Number(daysToAdd));
  return d.toISOString().split('T')[0];
}

function loadLedger() {
  if (!fs.existsSync(LEDGER_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function saveLedger(entries) {
  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(entries, null, 2), { mode: 0o600 });
}

function issueLicense({
  titular,
  email,
  tipo = 'ANUAL',
  dias,
  sucursales = 3,
  medicos = 5,
  multi = true,
  referencia = 'Transferencia / Manual',
}) {
  const { privateKeyPem } = ensureKeypair();
  const cleanTipo = String(tipo || 'ANUAL').toUpperCase();
  const defaultDays = cleanTipo === 'DEMO' ? 14 : cleanTipo === 'MENSUAL' ? 30 : cleanTipo === 'VITALICIA' ? 36500 : 365;
  const durationDays = Number.isFinite(Number(dias)) && Number(dias) > 0 ? Number(dias) : defaultDays;

  const fechaEmision = new Date().toISOString().split('T')[0];
  const fechaExpiracion = calculateFutureDate(durationDays);
  const codigo = `KK-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const payload = {
    titular: String(titular || 'Clínica Dental').trim(),
    email: String(email || 'contacto@clinica.com').trim(),
    tipo: cleanTipo,
    fecha_emision: fechaEmision,
    fecha_expiracion: fechaExpiracion,
    codigo,
    sucursales_max: Number(sucursales) || 1,
    max_medicos: Number(medicos) || 1,
    addon_multi_medicos: Boolean(multi),
    actualizaciones_hasta: fechaExpiracion,
    createdAt: Date.now(),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signatureB64 = crypto
    .sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem)
    .toString('base64url');
  const token = `KK2.${payloadB64}.${signatureB64}`;

  const ledger = loadLedger();
  const record = {
    ...payload,
    referencia_pago: referencia,
    emitida_en: new Date().toISOString(),
    token,
  };
  ledger.unshift(record);
  saveLedger(ledger);

  return record;
}

function verifyTokenCli(token) {
  const { publicKeyPem } = ensureKeypair();
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'KK2') {
    console.error('❌ Formato inválido. Las licencias Ed25519 comienzan con "KK2."');
    process.exit(1);
  }
  const [, payloadB64, sigB64] = parts;
  const ok = crypto.verify(
    null,
    Buffer.from(payloadB64, 'utf8'),
    publicKeyPem,
    Buffer.from(sigB64, 'base64url')
  );
  if (!ok) {
    console.error('❌ FIRMA INVÁLIDA: Esta licencia fue alterada o no fue firmada con tu llave privada.');
    process.exit(1);
  }
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  const exp = new Date(payload.fecha_expiracion + 'T23:59:59');
  const daysRemaining = payload.tipo === 'VITALICIA'
    ? 9999
    : Math.max(0, Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));

  console.log('\n✔ LICENCIA AUTÉNTICA (Ed25519 Verificada):');
  console.log(JSON.stringify({ ...payload, dias_restantes: daysRemaining, vigente: daysRemaining > 0 }, null, 2));
}

function listLicensesCli() {
  const ledger = loadLedger();
  console.log(`\n=== Registro Local de Licencias Emitidas (${ledger.length}) ===\n`);
  if (ledger.length === 0) {
    console.log('Aún no has emitido licencias desde este equipo.');
    return;
  }
  for (const item of ledger) {
    const exp = new Date(item.fecha_expiracion + 'T23:59:59');
    const days = item.tipo === 'VITALICIA'
      ? 9999
      : Math.max(0, Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    const status = days > 0 ? `ACTIVA (${days}d)` : 'EXPIRADA';
    console.log(
      `• [${item.codigo}] ${item.titular} (${item.email}) | ${item.tipo} | ${status} | Vence: ${item.fecha_expiracion} | Ref: ${item.referencia_pago || 'N/A'}`
    );
  }
  console.log(`\nArchivo de registro portable: ${LEDGER_PATH}\n`);
}

function exportMigrationKit() {
  ensureKeypair();
  const stamp = new Date().toISOString().split('T')[0];
  const exportDir = path.join(ROOT_DIR, `konenekoh-vendor-kit-${stamp}`);
  fs.mkdirSync(exportDir, { recursive: true, mode: 0o700 });
  fs.copyFileSync(PRIVATE_KEY_PATH, path.join(exportDir, 'konenekoh-license-private.pem'));
  fs.copyFileSync(PUBLIC_KEY_PATH, path.join(exportDir, 'license-public.pem'));
  if (fs.existsSync(LEDGER_PATH)) {
    fs.copyFileSync(LEDGER_PATH, path.join(exportDir, 'clientes-licencias.json'));
  }
  fs.writeFileSync(
    path.join(exportDir, 'LEEME-MIGRACION.txt'),
    [
      'KIT PORTABLE DE LICENCIAS KONENEKOH (ED25519)',
      '=============================================',
      '',
      '1. Guarda esta carpeta en un lugar seguro (USB cifrada o bóveda en la nube privada).',
      '2. NUNCA entregues "konenekoh-license-private.pem" a tus clientes.',
      '3. Para migrar a una nueva computadora:',
      '   - Instala el proyecto KoneneKoh en la nueva PC.',
      '   - Copia "konenekoh-license-private.pem" y "clientes-licencias.json" dentro de la carpeta keys/',
      '   - Asegúrate de que "server/license-public.pem" coincida con la llave pública.',
      '   - Ejecuta "npm run license" para seguir emitiendo licencias compatibles con todos tus clientes.',
    ].join('\n')
  );
  console.log(`\n✔ Kit de migración creado en: ${exportDir}`);
  console.log('  Copia esa carpeta a tu nuevo equipo (o USB de respaldo) cuando cambies de computadora.\n');
}

function parseFlags(args) {
  const out = {};
  for (const arg of args) {
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        out[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        out[arg.slice(2)] = true;
      }
    }
  }
  return out;
}

async function interactiveMenu() {
  ensureKeypair();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

  try {
    console.log('\n============================================================');
    console.log('  KoneneKoh — Gestor Local de Licencias (Ed25519 Portable)');
    console.log('============================================================');
    console.log('  [1] Emitir nueva licencia / renovación para cliente');
    console.log('  [2] Ver historial de licencias emitidas');
    console.log('  [3] Verificar una clave KK2...');
    console.log('  [4] Exportar Kit de Migración para otro equipo');
    console.log('  [0] Salir\n');

    const opt = (await ask('Selecciona una opción: ')).trim();
    if (opt === '1') {
      const titular = await ask('Nombre del Médico o Clínica: ');
      const email = await ask('Correo del cliente: ');
      const tipo = (await ask('Plan (DEMO / MENSUAL / ANUAL / VITALICIA) [ANUAL]: ')).trim() || 'ANUAL';
      const dias = await ask('Días de vigencia (Enter para usar estándar del plan): ');
      const sucursales = await ask('Máximo de sucursales [3]: ');
      const medicos = await ask('Máximo de médicos [5]: ');
      const multiRaw = (await ask('¿Habilitar módulo Multi-Médico? (s/n) [s]: ')).trim().toLowerCase();
      const referencia = await ask('Referencia de pago (ej. SPEI-8492 / Efectivo): ');

      const rec = issueLicense({
        titular,
        email,
        tipo,
        dias: dias ? Number(dias) : undefined,
        sucursales: sucursales ? Number(sucursales) : 3,
        medicos: medicos ? Number(medicos) : 5,
        multi: multiRaw !== 'n',
        referencia: referencia || 'Transferencia / Manual',
      });

      console.log('\n✔ LICENCIA EMITIDA Y GUARDADA EN TU REGISTRO LOCAL:');
      console.log(`  Código:     ${rec.codigo}`);
      console.log(`  Titular:    ${rec.titular} (${rec.email})`);
      console.log(`  Plan:       ${rec.tipo} | Vence: ${rec.fecha_expiracion}`);
      console.log(`  Límites:    ${rec.sucursales_max} sucursales | ${rec.max_medicos} médicos (Multi: ${rec.addon_multi_medicos ? 'Sí' : 'No'})`);
      console.log('\n--- ENVÍA ESTA CLAVE AL CLIENTE ---\n');
      console.log(rec.token);
      console.log('\n-----------------------------------\n');
    } else if (opt === '2') {
      listLicensesCli();
    } else if (opt === '3') {
      const tok = await ask('Pega la clave KK2... a verificar: ');
      verifyTokenCli(tok);
    } else if (opt === '4') {
      exportMigrationKit();
    }
  } finally {
    rl.close();
  }
}

const [cmd, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);

if (!cmd) {
  await interactiveMenu();
} else if (cmd === 'emitir') {
  const rec = issueLicense({
    titular: flags.titular || 'Clínica Dental',
    email: flags.email || 'contacto@clinica.com',
    tipo: flags.tipo || 'ANUAL',
    dias: flags.dias,
    sucursales: flags.sucursales || 3,
    medicos: flags.medicos || 5,
    multi: flags.multi !== 'false',
    referencia: flags.referencia || 'Transferencia / Manual',
  });
  console.log('\n✔ LICENCIA EMITIDA:');
  console.log(`Código: ${rec.codigo} | Vence: ${rec.fecha_expiracion}`);
  console.log(`\n${rec.token}\n`);
} else if (cmd === 'listar') {
  listLicensesCli();
} else if (cmd === 'verificar') {
  verifyTokenCli(rest[0] || flags.token);
} else if (cmd === 'exportar-kit') {
  exportMigrationKit();
} else {
  console.log('Comandos disponibles: emitir | listar | verificar <token> | exportar-kit');
  process.exit(1);
}
