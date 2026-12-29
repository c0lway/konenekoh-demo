import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(ROOT_DIR, 'server', 'index.js');
const LOG_PATH = path.join(ROOT_DIR, 'server', 'clinica.log');
const PORT = Number(process.env.PORT) || 5001;

async function isAlreadyHealthy() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

function appendLog(line) {
  try {
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`);
  } catch {}
}

function rotateLogIfLarge() {
  try {
    if (fs.existsSync(LOG_PATH) && fs.statSync(LOG_PATH).size > 5 * 1024 * 1024) {
      fs.renameSync(LOG_PATH, `${LOG_PATH}.old`);
    }
  } catch {}
}

function startChild() {
  rotateLogIfLarge();
  appendLog(`Iniciando servidor KoneneKoh (${process.execPath})...`);

  const outFd = fs.openSync(LOG_PATH, 'a');
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT_DIR,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), KONENEKOH_SUPERVISED: '1' },
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
  });

  console.log(`KoneneKoh Supervisor activo (PID servidor: ${child.pid}) -> http://localhost:${PORT}`);
  console.log(`Logs guardados en: ${LOG_PATH}`);
  console.log('(Puedes minimizar esta ventana; no la cierres mientras uses la clinica)');

  child.on('exit', (code, signal) => {
    try { fs.closeSync(outFd); } catch {}
    appendLog(`Servidor detenido (code=${code}, signal=${signal}). Reiniciando en 2s...`);
    setTimeout(startChild, 2000);
  });
}

(async () => {
  if (await isAlreadyHealthy()) {
    console.log(`KoneneKoh ya se encuentra corriendo en http://localhost:${PORT}`);
    process.exit(0);
  }
  startChild();
})();
