import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Extrae "owner/repo" desde una URL remota de GitHub (HTTPS o SSH).
 */
export function parseGithubSlugFromRemote(remoteUrl) {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return null;
  const httpsMatch = raw.match(/^https?:\/\/(?:[^@]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (httpsMatch) return `${httpsMatch[1]}/${httpsMatch[2]}`;
  const sshMatch = raw.match(/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/i);
  if (sshMatch) return `${sshMatch[1]}/${sshMatch[2]}`;
  return null;
}

/**
 * Parsea argumentos CLI de publicar-release.
 */
export function parseReleaseArgs(argv = []) {
  const opts = {
    version: null,
    notes: [],
    repo: null,
    skipBuild: false,
    withPages: false,
    withWindows: false,
    dryRun: false,
    targetCommitish: 'main',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--version' || arg === '-v') {
      opts.version = (argv[++i] || '').replace(/^v/i, '');
    } else if (arg === '--notes' || arg === '-n') {
      if (argv[i + 1]) opts.notes.push(argv[++i]);
    } else if (arg === '--repo' || arg === '-r') {
      opts.repo = argv[++i] || null;
    } else if (arg === '--target' || arg === '-t') {
      opts.targetCommitish = argv[++i] || 'main';
    } else if (arg === '--skip-build') {
      opts.skipBuild = true;
    } else if (arg === '--with-pages') {
      opts.withPages = true;
    } else if (arg === '--with-windows') {
      opts.withWindows = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (!arg.startsWith('-') && !opts.version) {
      opts.version = arg.replace(/^v/i, '');
    }
  }
  return opts;
}

/**
 * Construye el cuerpo Markdown del Release en GitHub a partir del manifest.
 */
export function buildReleaseBody(manifest) {
  const changelog = Array.isArray(manifest?.changelog) && manifest.changelog.length > 0
    ? manifest.changelog
    : [`Actualización KoneneKoh v${manifest?.version || ''}`];

  const lines = [
    `## KoneneKoh Smile Maker v${manifest.version}`,
    ``,
    `**Fecha de publicación:** ${manifest.releaseDate || new Date().toISOString().split('T')[0]}`,
    ``,
    `### Novedades y mejoras`,
    ...changelog.map((item) => `- ${item}`),
    ``,
    `### Verificación de integridad`,
    `- **Paquete:** \`${manifest.bundleFileName}\``,
    `- **Archivos incluidos:** ${manifest.fileCount}`,
    `- **SHA-256:** \`${manifest.sha256}\``,
  ];
  return lines.join('\n');
}

/**
 * Obtiene un token de GitHub sin imprimirlo nunca (ENV o git credential fill en osxkeychain).
 */
export function resolveGithubToken(rootDir = ROOT_DIR) {
  const envToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (envToken) return envToken;

  const out = execFileSync('git', ['credential', 'fill'], {
    cwd: rootDir,
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
  });
  const parsed = {};
  for (const line of out.split('\n')) {
    const idx = line.indexOf('=');
    if (idx > 0) parsed[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  if (!parsed.password) {
    throw new Error(
      'No se encontró credencial de GitHub en GITHUB_TOKEN ni en git credential helper (osxkeychain).'
    );
  }
  return parsed.password;
}

/**
 * Crea o actualiza de forma idempotente un Release en GitHub y sube sus assets (manifest.json + .kkupdate).
 */
export async function upsertAndUploadGithubRelease({
  repoSlug,
  token,
  manifest,
  manifestPath,
  bundlePath,
  targetCommitish = 'main',
  apiBaseUrl = 'https://api.github.com',
  dryRun = false,
}) {
  const tagName = `v${manifest.version}`;
  const releaseTitle = `KoneneKoh Smile Maker v${manifest.version}`;
  const releaseBody = buildReleaseBody(manifest);
  const manifestName = path.basename(manifestPath);
  const bundleName = manifest.bundleFileName || path.basename(bundlePath);

  if (dryRun) {
    return {
      dryRun: true,
      tag: tagName,
      repo: repoSlug,
      title: releaseTitle,
      assets: [manifestName, bundleName],
    };
  }

  const baseHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'KoneneKoh-Release-Publisher/1.0',
  };

  // 1. Verificar si ya existe un release para este tag
  const existingResp = await fetch(`${apiBaseUrl}/repos/${repoSlug}/releases/tags/${encodeURIComponent(tagName)}`, {
    headers: baseHeaders,
  });

  let releaseData;
  if (existingResp.status === 200) {
    const existing = await existingResp.json();
    const patchResp = await fetch(`${apiBaseUrl}/repos/${repoSlug}/releases/${existing.id}`, {
      method: 'PATCH',
      headers: { ...baseHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: releaseTitle,
        body: releaseBody,
        draft: false,
        prerelease: false,
        make_latest: 'true',
      }),
    });
    if (!patchResp.ok) {
      throw new Error(`Error al actualizar Release ${tagName} (HTTP ${patchResp.status}): ${await patchResp.text()}`);
    }
    releaseData = await patchResp.json();
  } else if (existingResp.status === 404) {
    const createResp = await fetch(`${apiBaseUrl}/repos/${repoSlug}/releases`, {
      method: 'POST',
      headers: { ...baseHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tagName,
        target_commitish: targetCommitish,
        name: releaseTitle,
        body: releaseBody,
        draft: false,
        prerelease: false,
        make_latest: 'true',
      }),
    });
    if (!createResp.ok) {
      throw new Error(`Error al crear Release ${tagName} (HTTP ${createResp.status}): ${await createResp.text()}`);
    }
    releaseData = await createResp.json();
  } else {
    throw new Error(`Error consultando tag ${tagName} (HTTP ${existingResp.status}): ${await existingResp.text()}`);
  }

  // 2. Eliminar assets con el mismo nombre si ya existían para evitar HTTP 422
  const existingAssets = Array.isArray(releaseData.assets) ? releaseData.assets : [];
  const filesToUpload = [
    { filePath: manifestPath, assetName: manifestName, contentType: 'application/json' },
    { filePath: bundlePath, assetName: bundleName, contentType: 'application/octet-stream' },
  ];

  for (const item of filesToUpload) {
    const dup = existingAssets.find((a) => a.name === item.assetName);
    if (dup) {
      const delResp = await fetch(`${apiBaseUrl}/repos/${repoSlug}/releases/assets/${dup.id}`, {
        method: 'DELETE',
        headers: baseHeaders,
      });
      if (!delResp.ok) {
        throw new Error(`Error reemplazando asset previo ${item.assetName} (HTTP ${delResp.status})`);
      }
    }

    const uploadBase = String(releaseData.upload_url || '').replace(/\{[^}]*\}$/, '');
    if (!uploadBase) {
      throw new Error('GitHub no devolvió upload_url para adjuntar archivos.');
    }
    const buf = fs.readFileSync(item.filePath);
    const upUrl = `${uploadBase}?name=${encodeURIComponent(item.assetName)}`;
    const upResp = await fetch(upUrl, {
      method: 'POST',
      headers: {
        ...baseHeaders,
        'Content-Type': item.contentType,
        'Content-Length': String(buf.length),
      },
      body: buf,
    });
    if (!upResp.ok) {
      throw new Error(`Error subiendo ${item.assetName} (HTTP ${upResp.status}): ${await upResp.text()}`);
    }
  }

  return {
    dryRun: false,
    tag: tagName,
    repo: repoSlug,
    htmlUrl: releaseData.html_url,
    assets: filesToUpload.map((f) => f.assetName),
  };
}

async function runCli() {
  const opts = parseReleaseArgs(process.argv.slice(2));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const targetVersion = opts.version || pkg.version;

  let repoSlug = opts.repo;
  if (!repoSlug) {
    const remoteUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim();
    repoSlug = parseGithubSlugFromRemote(remoteUrl);
  }
  if (!repoSlug) {
    throw new Error('No se pudo determinar owner/repo desde git remote origin.');
  }

  if (!opts.skipBuild && !opts.dryRun) {
    const noteFlags = opts.notes.flatMap((n) => ['--notes', n]);
    console.log(`\n1. Generando paquetes firmados v${targetVersion} (pruebas + estable)...`);
    execFileSync(
      'node',
      [path.join(ROOT_DIR, 'scripts', 'crear-actualizacion.mjs'), '--channel', 'pruebas', '--version', targetVersion, ...noteFlags],
      { cwd: ROOT_DIR, stdio: 'inherit' }
    );
    execFileSync(
      'node',
      [path.join(ROOT_DIR, 'scripts', 'crear-actualizacion.mjs'), '--channel', 'estable', '--version', targetVersion, ...noteFlags],
      { cwd: ROOT_DIR, stdio: 'inherit' }
    );

    if (opts.withWindows) {
      console.log('\n2. Reconstruyendo KoneneKoh-Windows-Kit...');
      execSync('npm run package:windows', { cwd: ROOT_DIR, stdio: 'inherit' });
    }
  }

  const manifestPath = path.join(ROOT_DIR, 'releases', 'estable', 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No existe ${manifestPath}. Ejecuta primero "npm run package:update -- --channel estable".`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const bundlePath = path.join(ROOT_DIR, 'releases', 'estable', manifest.bundleFileName);
  if (!fs.existsSync(bundlePath)) {
    throw new Error(`No existe el paquete firmado: ${bundlePath}`);
  }

  if (!opts.dryRun) {
    // Asegurar que la rama principal en GitHub esté al día antes de crear el tag
    console.log(`\n3. Verificando push de rama ${opts.targetCommitish} en ${repoSlug}...`);
    execFileSync('git', ['push', 'origin', opts.targetCommitish], { cwd: ROOT_DIR, stdio: 'inherit' });
  }

  const token = opts.dryRun ? 'dry-run-token' : resolveGithubToken(ROOT_DIR);
  console.log(`\n4. Publicando GitHub Release v${manifest.version} en ${repoSlug}...`);
  const published = await upsertAndUploadGithubRelease({
    repoSlug,
    token,
    manifest,
    manifestPath,
    bundlePath,
    targetCommitish: opts.targetCommitish,
    dryRun: opts.dryRun,
  });

  if (opts.withPages && !opts.dryRun) {
    console.log('\n5. Desplegando sitio web y demo interactiva (gh-pages)...');
    execSync('npm run deploy', { cwd: ROOT_DIR, stdio: 'inherit' });
  }

  console.log('\n============================================================');
  console.log(opts.dryRun ? '✔ Simulación (dry-run) completada:' : '✔ Release publicado correctamente en GitHub:');
  console.log(`  Repositorio : ${published.repo}`);
  console.log(`  Tag         : ${published.tag}`);
  if (published.htmlUrl) console.log(`  URL         : ${published.htmlUrl}`);
  console.log(`  Assets      : ${published.assets.join(', ')}`);
  console.log('============================================================\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error('❌ Error publicando Release en GitHub:', err.message);
    process.exit(1);
  });
}
