import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PRIVATE_KEY_PATH = path.join(ROOT_DIR, 'keys', 'konenekoh-license-private.pem');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');

if (!fs.existsSync(PRIVATE_KEY_PATH)) {
  console.error('❌ No se encontró la llave privada Ed25519 en keys/konenekoh-license-private.pem.');
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { channel: 'estable', version: null, notes: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--channel' || arg === '-c') {
      opts.channel = (argv[++i] || 'estable').toLowerCase();
    } else if (arg === '--version' || arg === '-v') {
      opts.version = argv[++i];
    } else if (arg === '--notes' || arg === '-n') {
      if (argv[i + 1]) opts.notes.push(argv[++i]);
    } else if (!arg.startsWith('-') && !opts.version) {
      opts.version = arg;
    }
  }
  if (opts.channel !== 'pruebas' && opts.channel !== 'estable') {
    console.error('❌ Canal inválido. Usa --channel pruebas o --channel estable.');
    process.exit(1);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
const version = (opts.version || pkg.version || '2.5.2').replace(/^v/i, '');

if (opts.version && pkg.version !== version) {
  pkg.version = version;
  fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`✔ package.json actualizado a v${version}`);
}

console.log(`1. Compilando interfaz de producción (dist/) para v${version} [canal: ${opts.channel}]...`);
execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });

const excludeRel = new Set([
  'server/konenekoh.db',
  'server/konenekoh.db-wal',
  'server/konenekoh.db-shm',
  'server/clinica.log',
  'server/clinica.log.old',
  'server/backups',
  'server/uploads',
  'deploy/instaladores',
  'deploy/run-hidden.vbs',
]);

const files = [];
function collectFiles(absPath) {
  const rel = path.relative(ROOT_DIR, absPath).replace(/\\/g, '/');
  if (excludeRel.has(rel)) return;
  const stat = fs.statSync(absPath);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(absPath)) {
      collectFiles(path.join(absPath, entry));
    }
  } else {
    const buf = fs.readFileSync(absPath);
    files.push({
      path: rel,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      contentBase64: buf.toString('base64'),
    });
  }
}

for (const target of ['dist', 'server', 'deploy', 'package.json', 'package-lock.json']) {
  const full = path.join(ROOT_DIR, target);
  if (fs.existsSync(full)) collectFiles(full);
}

const releasedAt = new Date().toISOString();
const manifest = {
  product: 'KoneneKoh Smile Maker',
  channel: opts.channel,
  version,
  releasedAt,
  fileCount: files.length,
  filesDigest: crypto
    .createHash('sha256')
    .update(files.map((f) => `${f.path}:${f.sha256}`).join('\n'))
    .digest('hex'),
};

const manifestB64 = Buffer.from(JSON.stringify(manifest)).toString('base64url');
const privateKeyPem = fs.readFileSync(PRIVATE_KEY_PATH, 'utf8');
const signature = crypto.sign(null, Buffer.from(manifestB64, 'utf8'), privateKeyPem).toString('base64url');

const bundle = {
  format: 'KK_UPDATE_V1',
  manifest,
  manifestB64,
  signature,
  files,
};

const releaseDir = path.join(ROOT_DIR, 'releases', opts.channel);
fs.mkdirSync(releaseDir, { recursive: true });

const bundleFileName = `konenekoh-update-v${version}.kkupdate`;
const outFile = path.join(releaseDir, bundleFileName);
const bundleBuffer = Buffer.from(JSON.stringify(bundle));
fs.writeFileSync(outFile, bundleBuffer);

const feedManifest = {
  product: 'KoneneKoh Smile Maker',
  channel: opts.channel,
  version,
  releaseDate: releasedAt.split('T')[0],
  releasedAt,
  changelog: opts.notes.length
    ? opts.notes
    : [
        `Actualización KoneneKoh v${version} (${opts.channel}).`,
        'Mejoras de estabilidad, seguridad y compatibilidad clínica.',
      ],
  bundleFileName,
  bundleUrl: bundleFileName,
  sha256: crypto.createHash('sha256').update(bundleBuffer).digest('hex'),
  sizeBytes: bundleBuffer.length,
  fileCount: files.length,
};

const feedPath = path.join(releaseDir, 'manifest.json');
fs.writeFileSync(feedPath, JSON.stringify(feedManifest, null, 2));

const sizeMb = (bundleBuffer.length / (1024 * 1024)).toFixed(2);
console.log(`\n============================================================`);
console.log(`✔ Paquete firmado generado [canal: ${opts.channel}]`);
console.log(`  Paquete : ${outFile} (${sizeMb} MB, ${files.length} archivos)`);
console.log(`  Feed    : ${feedPath}`);
if (opts.channel === 'pruebas') {
  console.log(`\n-> Tu Mac ya sirve este canal automáticamente al correr "npm run crm".`);
} else {
  console.log(`\n-> Para publicar a TODOS los clientes en GitHub Releases:`);
  console.log(`   Crea un Release con tag "v${version}" en GitHub y adjunta ambos archivos:`);
  console.log(`   1) ${feedPath}`);
  console.log(`   2) ${outFile}`);
}
console.log(`============================================================\n`);
