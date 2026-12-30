import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const WEBSITE_DIR = path.join(ROOT_DIR, 'website');
const PAGES_OUT = path.join(ROOT_DIR, 'pages-dist');

function copyRecursive(src, dest) {
  if (path.basename(src) === '.DS_Store') return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

console.log('1. Compilando demo interactiva (dist/)...');
execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });

console.log('2. Preparando paquete público para GitHub Pages (pages-dist/)...');
if (fs.existsSync(PAGES_OUT)) {
  fs.rmSync(PAGES_OUT, { recursive: true, force: true });
}
fs.mkdirSync(PAGES_OUT, { recursive: true });

// Sitio web comercial en la raíz (/)
copyRecursive(WEBSITE_DIR, PAGES_OUT);

// Copiar capturas reales desde docs/capturas/ (excluyendo README.md) para la web pública
const capturesSrc = path.join(ROOT_DIR, 'docs', 'capturas');
const capturesDest = path.join(PAGES_OUT, 'capturas');
if (fs.existsSync(capturesSrc)) {
  fs.mkdirSync(capturesDest, { recursive: true });
  for (const file of fs.readdirSync(capturesSrc)) {
    if (/\.(png|jpe?g|webp|svg)$/i.test(file)) {
      fs.copyFileSync(path.join(capturesSrc, file), path.join(capturesDest, file));
    }
  }
}

// Presentación comercial responsive en /presentacion/
const presSrc = path.join(ROOT_DIR, 'docs', 'presentacion_konenekoh.html');
const presDestDir = path.join(PAGES_OUT, 'presentacion');
if (fs.existsSync(presSrc)) {
  fs.mkdirSync(presDestDir, { recursive: true });
  fs.copyFileSync(presSrc, path.join(presDestDir, 'index.html'));
  const docsFavicon = path.join(ROOT_DIR, 'docs', 'favicon.svg');
  if (fs.existsSync(docsFavicon)) {
    fs.copyFileSync(docsFavicon, path.join(presDestDir, 'favicon.svg'));
  }
  if (fs.existsSync(capturesSrc)) {
    const presCaptures = path.join(presDestDir, 'capturas');
    fs.mkdirSync(presCaptures, { recursive: true });
    for (const file of fs.readdirSync(capturesSrc)) {
      if (/\.(png|jpe?g|webp|svg)$/i.test(file)) {
        fs.copyFileSync(path.join(capturesSrc, file), path.join(presCaptures, file));
      }
    }
  }
}

// App interactiva en modo demo bajo /demo/
copyRecursive(DIST_DIR, path.join(PAGES_OUT, 'demo'));

// Evitar que Jekyll ignore carpetas o archivos estáticos en GitHub Pages
fs.writeFileSync(path.join(PAGES_OUT, '.nojekyll'), '');

console.log(`✔ Sitio público armado en: ${PAGES_OUT}`);
console.log('  -> Raíz (/): Página comercial de KoneneKoh (website/index.html)');
console.log('  -> /presentacion/: Presentación comercial responsive (docs/presentacion_konenekoh.html)');
console.log('  -> /demo/: Demo interactiva compilada (dist/)');
