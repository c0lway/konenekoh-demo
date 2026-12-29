import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'konenekoh-updates-test-'));
process.env.KONENEKOH_NO_LISTEN = '1';
process.env.KONENEKOH_DB_PATH = path.join(tempRoot, 'updates.db');
process.env.KONENEKOH_BACKUPS_DIR = path.join(tempRoot, 'backups');
process.env.KONENEKOH_UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.KONENEKOH_AUTH_SECRET = 'test-auth-secret-suite-64-chars-long-00112233445566778899aabb';
process.env.KONENEKOH_LICENSE_SECRET = 'test-license-secret-suite-00112233445566778899';

const { getInstalledVersion, compareVersions } = await import('../server/version.js');
const { verifyAndApplyUpdateBundle } = await import('../deploy/aplicar-actualizacion.mjs');
const { app } = await import('../server/index.js');
const { db } = await import('../server/db.js');

let clinicServer;
let clinicUrl;
let feedServer;
let feedUrl;
let adminToken;

function buildSignedBundle(version, relPath, contentText, extraForbidden = false) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const buf = Buffer.from(contentText, 'utf8');
  const files = [
    {
      path: extraForbidden ? 'runtime/node/node.exe' : relPath,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      contentBase64: buf.toString('base64'),
    },
  ];

  const manifest = {
    product: 'KoneneKoh Smile Maker',
    version,
    releasedAt: new Date().toISOString(),
    fileCount: files.length,
    filesDigest: crypto
      .createHash('sha256')
      .update(files.map((f) => `${f.path}:${f.sha256}`).join('\n'))
      .digest('hex'),
  };

  const manifestB64 = Buffer.from(JSON.stringify(manifest)).toString('base64url');
  const signature = crypto.sign(null, Buffer.from(manifestB64, 'utf8'), privateKey).toString('base64url');

  return {
    publicKeyPem: publicKey,
    bundle: {
      format: 'KK_UPDATE_V1',
      manifest,
      manifestB64,
      signature,
      files,
    },
  };
}

before(async () => {
  await new Promise((resolve) => {
    feedServer = http.createServer((req, res) => {
      if (req.url === '/updates/pruebas/manifest.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            product: 'KoneneKoh Smile Maker',
            channel: 'pruebas',
            version: '9.9.9',
            releaseDate: '2026-12-03',
            changelog: ['Mejora de pruebas en Tailscale'],
            bundleFileName: 'konenekoh-update-v9.9.9.kkupdate',
            bundleUrl: 'konenekoh-update-v9.9.9.kkupdate',
            sizeBytes: 1234,
          })
        );
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    feedServer.listen(0, '127.0.0.1', () => {
      const addr = feedServer.address();
      feedUrl = `http://127.0.0.1:${addr.port}`;
      process.env.UPDATE_FEED_PRUEBAS_URL = `${feedUrl}/updates/pruebas/manifest.json`;
      process.env.UPDATE_FEED_ESTABLE_URL = 'http://127.0.0.1:9/offline/manifest.json';
      resolve();
    });
  });

  await new Promise((resolve) => {
    clinicServer = app.listen(0, '127.0.0.1', () => {
      const addr = clinicServer.address();
      clinicUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${clinicUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'raguilar', password: 'Ab123456' }),
    });
    const data = await res.json();
    if (res.status === 200 && data.token) {
      adminToken = data.token;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
});

after(async () => {
  await new Promise((resolve) => (clinicServer ? clinicServer.close(resolve) : resolve()));
  await new Promise((resolve) => (feedServer ? feedServer.close(resolve) : resolve()));
  await new Promise((resolve) => db.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('Version helpers y verificación criptográfica de paquetes .kkupdate', () => {
  assert.ok(getInstalledVersion().length >= 3);
  assert.equal(compareVersions('2.5.3', '2.5.2'), 1);
  assert.equal(compareVersions('v2.5.2', '2.5.2'), 0);
  assert.equal(compareVersions('2.5.1', '2.5.2'), -1);

  const installDir = path.join(tempRoot, 'mock-install');
  fs.mkdirSync(installDir, { recursive: true });

  const { publicKeyPem, bundle } = buildSignedBundle('2.5.3', 'dist/test.txt', 'hola-konenekoh');
  const res = verifyAndApplyUpdateBundle(bundle, { rootDir: installDir, publicKeyPem });
  assert.equal(res.version, '2.5.3');
  assert.equal(res.appliedFiles, 1);
  assert.equal(fs.readFileSync(path.join(installDir, 'dist/test.txt'), 'utf8'), 'hola-konenekoh');

  // Tampered file should be rejected
  const tampered = structuredClone(bundle);
  tampered.files[0].contentBase64 = Buffer.from('hacked', 'utf8').toString('base64');
  assert.throws(
    () => verifyAndApplyUpdateBundle(tampered, { rootDir: installDir, publicKeyPem }),
    /Checksum corrupto/
  );

  // Restricted paths (runtime/, .db-wal, .db-shm, .env.local) should be blocked
  const forbidden = buildSignedBundle('2.5.3', 'runtime/node/node.exe', 'bad', true);
  assert.throws(
    () => verifyAndApplyUpdateBundle(forbidden.bundle, { rootDir: installDir, publicKeyPem: forbidden.publicKeyPem }),
    /Ruta bloqueada por seguridad/
  );

  for (const blockedPath of ['server/konenekoh.db-wal', 'server/konenekoh.db-shm', '.env.production']) {
    const blocked = buildSignedBundle('2.5.3', blockedPath, 'overwrite');
    assert.throws(
      () => verifyAndApplyUpdateBundle(blocked.bundle, { rootDir: installDir, publicKeyPem: blocked.publicKeyPem }),
      /Ruta bloqueada por seguridad/
    );
  }
});

test('Canal pruebas remoto reporta actualización disponible y fallback offline en estable', async () => {
  const resPruebas = await fetch(`${clinicUrl}/api/licencia/updates/check?channel=pruebas`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(resPruebas.status, 200);
  const dataPruebas = await resPruebas.json();
  assert.equal(dataPruebas.channel, 'pruebas');
  assert.equal(dataPruebas.remoteReachable, true);
  assert.equal(dataPruebas.latestVersion, '9.9.9');
  assert.equal(dataPruebas.updateAvailable, true);

  const resEstable = await fetch(`${clinicUrl}/api/licencia/updates/check?channel=estable`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(resEstable.status, 200);
  const dataEstable = await resEstable.json();
  assert.equal(dataEstable.channel, 'estable');
  assert.equal(dataEstable.remoteReachable, false);
  assert.equal(dataEstable.updateAvailable, false);
});
