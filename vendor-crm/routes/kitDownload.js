import { execFileSync } from 'node:child_process';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function safeResolveKitPath(kitDir, relPath = '') {
  const cleanRel = decodeURIComponent(String(relPath || ''))
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (cleanRel.includes('..')) return null;
  const resolved = path.resolve(kitDir, cleanRel);
  const rootResolved = path.resolve(kitDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    return null;
  }
  return { cleanRel, resolved };
}

function ensureZipReady(kitDir, zipPath) {
  if (!fs.existsSync(kitDir)) return false;
  let needsBuild = !fs.existsSync(zipPath);
  if (!needsBuild) {
    try {
      const zipStat = fs.statSync(zipPath);
      const pkgPath = path.join(kitDir, 'package.json');
      if (fs.existsSync(pkgPath) && fs.statSync(pkgPath).mtimeMs > zipStat.mtimeMs) {
        needsBuild = true;
      }
    } catch {
      needsBuild = true;
    }
  }
  if (needsBuild) {
    if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });
    execFileSync('zip', ['-r', '-X', '-q', zipPath, '.', '-x', '*.DS_Store'], { cwd: kitDir });
  }
  return fs.existsSync(zipPath);
}

/**
 * Router de descarga en red (Tailscale / LAN) para KoneneKoh-Windows-Kit.
 */
export function createKitDownloadRouter({ rootDir, isTrustedClientIp }) {
  const router = express.Router();
  const kitDir = path.join(rootDir, 'KoneneKoh-Windows-Kit');
  const zipPath = path.join(rootDir, 'KoneneKoh-Windows-Kit.zip');

  router.use((req, res, next) => {
    const ip = req.socket?.remoteAddress || '';
    if (!isTrustedClientIp(ip)) {
      return res.status(403).send('Acceso permitido solo desde tu red privada Tailscale o local.');
    }
    next();
  });

  // Descargar el paquete completo en .zip
  router.get('/KoneneKoh-Windows-Kit.zip', (req, res) => {
    try {
      if (!ensureZipReady(kitDir, zipPath)) {
        return res.status(404).send('La carpeta KoneneKoh-Windows-Kit aún no ha sido generada. Ejecuta npm run package:windows.');
      }
      res.download(zipPath, 'KoneneKoh-Windows-Kit.zip');
    } catch (err) {
      res.status(500).send(`Error al comprimir el kit: ${err.message}`);
    }
  });

  // Descargar archivo individual dentro de KoneneKoh-Windows-Kit
  router.get(/^\/files\/(.*)$/, (req, res) => {
    const rawRel = req.params[0] || '';
    const check = safeResolveKitPath(kitDir, rawRel);
    if (!check || !fs.existsSync(check.resolved)) {
      return res.status(404).send('Archivo no encontrado.');
    }
    if (fs.statSync(check.resolved).isDirectory()) {
      return res.redirect(`/kit/browse/${check.cleanRel}`);
    }
    res.download(check.resolved, path.basename(check.resolved));
  });

  // Directorio navegable en HTML (raíz y subcarpetas)
  const renderDirectoryPage = (req, res, subRel = '') => {
    if (!fs.existsSync(kitDir)) {
      return res.status(404).send('KoneneKoh-Windows-Kit no existe aún. Ejecuta npm run package:windows en tu Mac.');
    }
    const check = safeResolveKitPath(kitDir, subRel);
    if (!check || !fs.existsSync(check.resolved) || !fs.statSync(check.resolved).isDirectory()) {
      return res.status(404).send('Directorio no encontrado.');
    }

    let zipSizeLabel = 'Generar ZIP';
    try {
      if (fs.existsSync(zipPath)) {
        zipSizeLabel = formatSize(fs.statSync(zipPath).size);
      }
    } catch {}

    const entries = fs
      .readdirSync(check.resolved, { withFileTypes: true })
      .filter((e) => e.name !== '.DS_Store')
      .sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const hostOrigin = `${req.protocol}://${req.get('host')}`;
    const psOneLiner = `$z="$env:TEMP\\KoneneKoh-Windows-Kit.zip"; Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {$_.CommandLine -match "supervisor\\.mjs|server[\\\\/]index\\.js"} | ForEach-Object {Stop-Process -Id $_.ProcessId -Force}; Invoke-WebRequest -Uri "${hostOrigin}/kit/KoneneKoh-Windows-Kit.zip" -OutFile $z -UseBasicParsing; Expand-Archive -Path $z -DestinationPath "C:\\KoneneKoh" -Force; & "C:\\KoneneKoh\\Instalar-KoneneKoh.bat"`;

    const parentRel = check.cleanRel ? check.cleanRel.split('/').slice(0, -1).join('/') : null;

    const rowsHtml = entries
      .map((entry) => {
        const entryRel = check.cleanRel ? `${check.cleanRel}/${entry.name}` : entry.name;
        const abs = path.join(check.resolved, entry.name);
        const st = fs.statSync(abs);
        const isDir = entry.isDirectory();
        const href = isDir ? `/kit/browse/${encodeURI(entryRel)}` : `/kit/files/${encodeURI(entryRel)}`;
        return `
        <tr class="hover:bg-cyan-50/40 border-b border-slate-100 text-xs">
          <td class="py-2.5 px-4 font-semibold">
            <a href="${href}" class="flex items-center space-x-2 text-[#0f4c5c] hover:text-[#0077b6] hover:underline">
              <span>${isDir ? '📁' : '📄'}</span>
              <span class="font-mono">${escHtml(entry.name)}${isDir ? '/' : ''}</span>
            </a>
          </td>
          <td class="py-2.5 px-3 text-slate-500 font-mono">${isDir ? 'Carpeta' : formatSize(st.size)}</td>
          <td class="py-2.5 px-3 text-slate-400 text-[11px] hidden sm:table-cell">${escHtml(st.mtime.toISOString().slice(0, 16).replace('T', ' '))}</td>
          <td class="py-2.5 px-4 text-right">
            <a href="${href}" class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${isDir ? 'bg-slate-100 text-slate-700' : 'bg-cyan-50 text-cyan-800 border border-cyan-200'}">
              ${isDir ? 'Abrir' : 'Descargar'}
            </a>
          </td>
        </tr>`;
      })
      .join('');

    res.send(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KoneneKoh — Descarga Kit Windows por Tailscale</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#f0f9fa] text-slate-800 min-h-screen p-3 sm:p-6">
  <div class="max-w-4xl mx-auto space-y-5">
    <div class="bg-gradient-to-r from-[#0f4c5c] via-teal-800 to-[#0077b6] rounded-3xl p-5 sm:p-6 text-white shadow-sm flex flex-wrap items-center justify-between gap-4">
      <div>
        <span class="text-[10px] font-black uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full text-cyan-200">
          Repositorio de Red Privada Tailscale
        </span>
        <h1 class="text-lg sm:text-2xl font-black mt-1.5">KoneneKoh-Windows-Kit</h1>
        <p class="text-xs text-cyan-100/90 mt-0.5">Descarga segura del kit limpio para actualizar tu equipo Windows de producción sin borrar datos.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <a href="/kit/KoneneKoh-Windows-Kit.zip"
          class="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-sm">
          ⬇ Descargar ZIP completo (${escHtml(zipSizeLabel)})
        </a>
        <a href="/crm" class="px-3.5 py-2.5 bg-white/15 hover:bg-white/25 text-white font-bold text-xs rounded-xl">
          Ir al CRM
        </a>
      </div>
    </div>

    <div class="bg-white rounded-3xl border border-cyan-200 p-4 sm:p-5 shadow-xs space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-xs font-black uppercase tracking-wider text-[#0f4c5c]">
          Actualización rápida desde PowerShell (Administrador) en tu PC Windows
        </h2>
        <button type="button" onclick="navigator.clipboard.writeText(document.getElementById('ps-cmd').textContent).then(()=>alert('Comando copiado'))"
          class="px-3 py-1 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 text-cyan-900 font-bold text-[11px] rounded-lg">
          Copiar comando
        </button>
      </div>
      <pre id="ps-cmd" class="p-3 bg-slate-900 text-cyan-300 rounded-2xl text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">${escHtml(psOneLiner)}</pre>
      <p class="text-[11px] text-emerald-700 font-bold">
        🛡️ Seguro: el ZIP no incluye server/konenekoh.db ni .env, por lo que conserva intactos tus pacientes, citas y licencia.
      </p>
    </div>

    <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
      <div class="px-4 py-3 bg-[#f0f9fa] border-b border-slate-200 flex items-center justify-between text-xs">
        <div class="font-mono font-bold text-slate-700">
          /KoneneKoh-Windows-Kit/${escHtml(check.cleanRel)}
        </div>
        ${parentRel !== null ? `<a href="${parentRel ? `/kit/browse/${encodeURI(parentRel)}` : '/kit'}" class="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-bold text-cyan-800 hover:bg-cyan-50">⬅ Subir nivel</a>` : ''}
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-400">
              <th class="py-2.5 px-4">Nombre</th>
              <th class="py-2.5 px-3">Tamaño</th>
              <th class="py-2.5 px-3 hidden sm:table-cell">Modificado</th>
              <th class="py-2.5 px-4 text-right">Acción</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </div>
</body>
</html>`);
  };

  router.get(['/', '/browse'], (req, res) => renderDirectoryPage(req, res, ''));
  router.get(/^\/browse\/(.*)$/, (req, res) => renderDirectoryPage(req, res, req.params[0] || ''));

  return router;
}
