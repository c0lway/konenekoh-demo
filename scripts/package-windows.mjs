import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'KoneneKoh-Windows-Kit');
const ZIP_PATH = path.join(ROOT_DIR, 'KoneneKoh-Windows-Kit.zip');

function copyRecursive(src, dest, excludeRelPaths = new Set()) {
  if (path.basename(src) === '.DS_Store') return;
  const rel = path.relative(ROOT_DIR, src).replace(/\\/g, '/');
  if (excludeRelPaths.has(rel)) return;

  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry), excludeRelPaths);
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

console.log('1. Compilando interfaz de produccion (dist/)...');
execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });

console.log('2. Limpiando carpeta destino KoneneKoh-Windows-Kit...');
if (fs.existsSync(OUT_DIR)) {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const excludeServerData = new Set([
  'server/konenekoh.db',
  'server/konenekoh.db-wal',
  'server/konenekoh.db-shm',
  'server/backups',
  'server/uploads',
  'deploy/run-hidden.vbs',
]);

const itemsToCopy = [
  'Instalar-KoneneKoh.bat',
  'Desinstalar-KoneneKoh.bat',
  'MANUAL-INSTALACION-WINDOWS.md',
  'package.json',
  'package-lock.json',
  '.env.example',
  'dist',
  'deploy',
  'server',
];

console.log('3. Empaquetando archivos limpios para Windows 10/11...');
for (const item of itemsToCopy) {
  const src = path.join(ROOT_DIR, item);
  if (fs.existsSync(src)) {
    copyRecursive(src, path.join(OUT_DIR, item), excludeServerData);
  }
}

// Create clean empty data dirs for Windows
fs.mkdirSync(path.join(OUT_DIR, 'server', 'backups'), { recursive: true });
fs.mkdirSync(path.join(OUT_DIR, 'server', 'uploads'), { recursive: true });

console.log('4. Comprimiendo archivo KoneneKoh-Windows-Kit.zip para descarga en red...');
if (fs.existsSync(ZIP_PATH)) {
  fs.rmSync(ZIP_PATH, { force: true });
}
try {
  execSync(`zip -r -X -q "${ZIP_PATH}" . -x "*.DS_Store"`, { cwd: OUT_DIR, stdio: 'inherit' });
} catch {
  console.warn('⚠ No se pudo generar el .zip automático con zip.');
}

console.log('\n============================================================');
console.log('✔ Paquete limpio para Windows creado en:');
console.log(`  Carpeta: ${OUT_DIR}`);
if (fs.existsSync(ZIP_PATH)) {
  console.log(`  Archivo: ${ZIP_PATH}`);
}
console.log('------------------------------------------------------------');
console.log('Instrucciones:');
console.log('1. (Opcional) Si quieres instalacion offline de Tailscale,');
console.log('   coloca tailscale-setup-latest.exe en:');
console.log('   KoneneKoh-Windows-Kit\\deploy\\instaladores\\');
console.log('2. Copia la carpeta "KoneneKoh-Windows-Kit" a tu PC Windows');
console.log('   (ej. en C:\\KoneneKoh) y haz doble clic en:');
console.log('   Instalar-KoneneKoh.bat');
console.log('============================================================\n');
