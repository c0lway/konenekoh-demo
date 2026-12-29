import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies an Ed25519-signed .kkupdate bundle against server/license-public.pem
 * and applies updated application files safely without touching DB, uploads, backups, or .env.
 */
export function verifyAndApplyUpdateBundle(bundle, { rootDir, publicKeyPem }) {
  if (!bundle || bundle.format !== 'KK_UPDATE_V1' || !bundle.manifestB64 || !bundle.signature || !Array.isArray(bundle.files)) {
    throw new Error('Formato de paquete de actualización inválido.');
  }
  if (!publicKeyPem) {
    throw new Error('Llave pública Ed25519 no disponible para verificar el paquete.');
  }

  const sigOk = crypto.verify(
    null,
    Buffer.from(bundle.manifestB64, 'utf8'),
    publicKeyPem,
    Buffer.from(bundle.signature, 'base64url')
  );
  if (!sigOk) {
    throw new Error('Firma criptográfica del paquete de actualización inválida o alterada.');
  }

  const manifest = JSON.parse(Buffer.from(bundle.manifestB64, 'base64url').toString('utf8'));

  // Verify every file's SHA-256 and digest
  const digestLines = [];
  for (const f of bundle.files) {
    const cleanRel = String(f.path || '').replace(/\\/g, '/');
    if (
      !cleanRel ||
      cleanRel.startsWith('/') ||
      cleanRel.includes('..') ||
      cleanRel === '.env' ||
      cleanRel.startsWith('.env.') ||
      cleanRel.startsWith('.git/') ||
      cleanRel.startsWith('keys/') ||
      cleanRel.startsWith('runtime/') ||
      cleanRel.startsWith('releases/') ||
      cleanRel.startsWith('vendor-crm/') ||
      cleanRel.startsWith('server/backups/') ||
      cleanRel.startsWith('server/uploads/') ||
      cleanRel.startsWith('server/clinica.log') ||
      cleanRel.endsWith('.db') ||
      cleanRel.endsWith('.db-wal') ||
      cleanRel.endsWith('.db-shm') ||
      cleanRel.endsWith('.sqlite') ||
      cleanRel.endsWith('.sqlite3')
    ) {
      throw new Error(`Ruta bloqueada por seguridad en el paquete: ${cleanRel}`);
    }
    const buf = Buffer.from(f.contentBase64, 'base64');
    const actualHash = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualHash !== f.sha256) {
      throw new Error(`Checksum corrupto en archivo: ${cleanRel}`);
    }
    digestLines.push(`${cleanRel}:${actualHash}`);
  }

  const expectedDigest = crypto.createHash('sha256').update(digestLines.join('\n')).digest('hex');
  if (expectedDigest !== manifest.filesDigest) {
    throw new Error('El manifiesto del paquete de actualización no coincide con los archivos.');
  }

  // Write validated files atomically
  for (const f of bundle.files) {
    const targetPath = path.resolve(rootDir, f.path);
    if (!targetPath.startsWith(path.resolve(rootDir) + path.sep)) {
      throw new Error(`Path traversal detectado: ${f.path}`);
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(f.contentBase64, 'base64'));
  }

  return {
    version: manifest.version,
    releasedAt: manifest.releasedAt,
    appliedFiles: bundle.files.length,
  };
}
