import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function getLocalLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('100.')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function findTailscaleBinary() {
  const candidates = process.platform === 'win32'
    ? [
        'tailscale',
        'C:\\Program Files\\Tailscale\\tailscale.exe',
        'C:\\Program Files (x86)\\Tailscale\\tailscale.exe',
      ]
    : [
        'tailscale',
        '/usr/local/bin/tailscale',
        '/usr/bin/tailscale',
        '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
      ];

  for (const bin of candidates) {
    try {
      if (bin.includes(path.sep) && !fs.existsSync(bin)) continue;
      execSync(`"${bin}" version`, { stdio: 'ignore' });
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function getTailscaleInfo(tailscaleBin) {
  if (!tailscaleBin) return { installed: false, running: false };
  try {
    const raw = execSync(`"${tailscaleBin}" status --json`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const parsed = JSON.parse(raw);
    const backendState = parsed.BackendState || '';
    const running = backendState === 'Running';
    const ipv4 = (parsed.TailscaleIPs || []).find((ip) => !ip.includes(':')) || null;
    const dnsName = (parsed.Self?.DNSName || '').replace(/\.$/, '') || null;
    return { installed: true, running, ipv4, dnsName, backendState };
  } catch {
    return { installed: true, running: false };
  }
}

async function main() {
  process.chdir(ROOT_DIR);
  const env = { ...process.env, NODE_ENV: 'production' };
  const port = env.PORT || '5001';

  console.log('\n============================================================');
  console.log(`  KoneneKoh Smile Maker — Launcher (${os.platform()} ${os.arch()})`);
  console.log('============================================================\n');

  // 1. Pre-flight check
  console.log('1. Ejecutando verificación de seguridad y base de datos...');
  try {
    execSync('node server/prodCheck.js', { stdio: 'inherit', env });
  } catch {
    console.error('\n❌ La verificación de producción falló. Revisa tu archivo .env o permisos.');
    process.exit(1);
  }

  // 2. Ensure dist/ exists
  const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    console.log('2. Compilando frontend de producción (dist/)...');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execSync(`${npmCmd} run build`, { stdio: 'inherit', env });
  } else {
    console.log('2. Bundle de producción (dist/) verificado.');
  }

  // 3. Detect Tailscale & network endpoints
  console.log('\n3. Verificando red privada Tailscale y direcciones de acceso...');
  const lanIp = getLocalLanIp();
  const tsBin = findTailscaleBinary();
  const tsInfo = getTailscaleInfo(tsBin);

  console.log(`   • Acceso en este equipo:   http://localhost:${port}`);
  console.log(`   • Acceso en red local LAN: http://${lanIp}:${port}`);

  if (!tsInfo.installed) {
    console.log('   ⚠ Tailscale no detectado. Puedes instalarlo desde https://tailscale.com/download');
  } else if (!tsInfo.running) {
    console.log('   ⚠ Tailscale está instalado pero detenido. Inicia sesión en la app de Tailscale.');
  } else {
    console.log('   ✔ Tailscale activo y conectado.');
    if (tsInfo.ipv4) {
      console.log(`   • Acceso privado Tailscale IP: http://${tsInfo.ipv4}:${port}`);
    }
    if (tsInfo.dnsName) {
      console.log(`   • Para habilitar HTTPS cifrado en tu clínica ejecuta una sola vez:`);
      console.log(`     "${tsBin}" serve --bg http://127.0.0.1:${port}`);
      console.log(`     URL segura resultante: https://${tsInfo.dnsName}`);
    }
  }

  // 4. Launch server/index.js
  console.log('\n4. Iniciando servidor clínico KoneneKoh...');
  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'server', 'index.js')], {
    stdio: 'inherit',
    env,
  });

  const forwardSignal = (sig) => {
    if (!child.killed) child.kill(sig);
  };
  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('Error fatal al iniciar KoneneKoh:', err);
  process.exit(1);
});
