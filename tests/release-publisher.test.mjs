import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseGithubSlugFromRemote,
  parseReleaseArgs,
  buildReleaseBody,
  upsertAndUploadGithubRelease,
} from '../scripts/publicar-release.mjs';

test('Release Publisher: parseGithubSlugFromRemote y parseReleaseArgs', () => {
  assert.equal(parseGithubSlugFromRemote('https://github.com/c0lway/konenekoh-demo.git'), 'c0lway/konenekoh-demo');
  assert.equal(parseGithubSlugFromRemote('git@github.com:c0lway/konenekoh-demo.git'), 'c0lway/konenekoh-demo');
  assert.equal(parseGithubSlugFromRemote('https://example.com/foo/bar.git'), null);

  const opts = parseReleaseArgs(['-v', 'v2.5.9', '--notes', 'Mejora 1', '-n', 'Mejora 2', '--with-pages', '--dry-run']);
  assert.equal(opts.version, '2.5.9');
  assert.deepEqual(opts.notes, ['Mejora 1', 'Mejora 2']);
  assert.equal(opts.withPages, true);
  assert.equal(opts.dryRun, true);
});

test('Release Publisher: upsertAndUploadGithubRelease crea/actualiza Release e idempotencia de assets', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-rel-test-'));
  const manifestPath = path.join(tmpDir, 'manifest.json');
  const bundlePath = path.join(tmpDir, 'konenekoh-update-v2.5.9.kkupdate');
  const manifest = {
    version: '2.5.9',
    releaseDate: '2026-12-30',
    changelog: ['Nota automatizada de prueba'],
    bundleFileName: 'konenekoh-update-v2.5.9.kkupdate',
    fileCount: 42,
    sha256: 'abc123def',
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  fs.writeFileSync(bundlePath, Buffer.from('kkupdate-binary-payload'));

  const calls = [];
  let baseUrl = '';

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, len: bodyStr.length });

      // Primera llamada: GET tag -> 404 para crear release nuevo
      if (req.method === 'GET' && req.url === '/repos/c0lway/konenekoh-demo/releases/tags/v2.5.9') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Not Found' }));
        return;
      }
      if (req.method === 'POST' && req.url === '/repos/c0lway/konenekoh-demo/releases') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 777,
            html_url: 'https://github.com/c0lway/konenekoh-demo/releases/tag/v2.5.9',
            upload_url: `${baseUrl}/uploads/releases/777/assets{?name,label}`,
            assets: [],
          })
        );
        return;
      }
      if (req.method === 'POST' && req.url.startsWith('/uploads/releases/777/assets?name=')) {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 99, state: 'uploaded' }));
        return;
      }
      res.writeHead(500);
      res.end('Unexpected route');
    });
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  try {
    const result = await upsertAndUploadGithubRelease({
      repoSlug: 'c0lway/konenekoh-demo',
      token: 'tok-test',
      manifest,
      manifestPath,
      bundlePath,
      apiBaseUrl: baseUrl,
    });

    assert.equal(result.tag, 'v2.5.9');
    assert.deepEqual(result.assets, ['manifest.json', 'konenekoh-update-v2.5.9.kkupdate']);
    assert.ok(buildReleaseBody(manifest).includes('Nota automatizada de prueba'));
    assert.equal(calls.length, 4); // GET tag + POST release + POST manifest.json + POST .kkupdate
    assert.equal(calls[2].url, '/uploads/releases/777/assets?name=manifest.json');
    assert.equal(calls[3].url, '/uploads/releases/777/assets?name=konenekoh-update-v2.5.9.kkupdate');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
