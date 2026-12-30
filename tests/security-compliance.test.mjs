import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'konenekoh-test-'));
process.env.KONENEKOH_NO_LISTEN = '1';
process.env.KONENEKOH_DB_PATH = path.join(tempRoot, 'test.db');
process.env.KONENEKOH_BACKUPS_DIR = path.join(tempRoot, 'backups');
process.env.KONENEKOH_UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.KONENEKOH_AUTH_SECRET = 'test-auth-secret-suite-64-chars-long-00112233445566778899aabb';
process.env.KONENEKOH_LICENSE_SECRET = 'test-license-secret-suite-00112233445566778899';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_stripe_konenekoh';
process.env.MERCADOPAGO_WEBHOOK_SECRET = 'mp_secret_test_konenekoh';

const { app } = await import('../server/index.js');
const { db } = await import('../server/db.js');

let server;
let baseUrl;
let adminToken;
let medicoToken;
let recepcionToken;

async function login(username, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return { status: res.status, data: await res.json() };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Wait for SQLite init & default seeds on fresh temporary DB
  for (let i = 0; i < 40; i++) {
    const attempt = await login('raguilar', 'Ab123456');
    if (attempt.status === 200 && attempt.data.token) {
      adminToken = attempt.data.token;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(adminToken, 'Admin token should be seeded and issued');

  medicoToken = (await login('dra.rebeca', 'Ab123456')).data.token;
  recepcionToken = (await login('recepcion', 'Ab123456')).data.token;
  assert.ok(medicoToken, 'Medico token should be issued');
  assert.ok(recepcionToken, 'Recepcion token should be issued');

  // Ensure initial async database seed (patients, consultas, recetas, notas) finished completely
  for (let i = 0; i < 40; i++) {
    const pRes = await fetch(`${baseUrl}/api/patients`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const patients = await pRes.json().catch(() => []);
    if (Array.isArray(patients) && patients.length >= 1) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 250));
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await new Promise((resolve) => db.close(resolve));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('Fase 1: Auth, scrypt migration y RBAC en backend', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/patients`);
  assert.equal(unauthRes.status, 401);

  const recAntecRes = await fetch(`${baseUrl}/api/patients/1/antecedentes`, {
    headers: { Authorization: `Bearer ${recepcionToken}` },
  });
  assert.equal(recAntecRes.status, 403);

  const medOwnMembrete = await fetch(`${baseUrl}/api/doctors/1/membrete`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ universidad: 'UNAM' }),
  });
  assert.equal(medOwnMembrete.status, 200);

  const medOtherMembrete = await fetch(`${baseUrl}/api/doctors/2/membrete`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ universidad: 'NOPE' }),
  });
  assert.equal(medOtherMembrete.status, 403);
});

test('Fase 2: Notas NOM-004 (sellado 24h y anulación lógica), archivos protegidos y backups VACUUM INTO', async () => {
  const createNotaRes = await fetch(`${baseUrl}/api/patients/1/notas`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fecha: '2026-11-11', nota: 'Nota clínica inicial de prueba' }),
  });
  assert.equal(createNotaRes.status, 201);
  const nota = await createNotaRes.json();
  assert.ok(nota.hash_integridad);
  assert.equal(nota.bloqueada_edicion, false);

  const sealRes = await fetch(`${baseUrl}/api/notas/${nota.id}/sellar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  assert.equal(sealRes.status, 200);

  const editAfterSeal = await fetch(`${baseUrl}/api/notas/${nota.id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nota: 'Modificación prohibida tras sellado' }),
  });
  assert.equal(editAfterSeal.status, 403);
  assert.equal((await editAfterSeal.json()).code, 'NOTE_SEALED');

  // Magic-byte upload check
  const fakeUpload = await fetch(`${baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: 'malicious.png',
      mimeType: 'image/png',
      dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      categoria: 'nota',
    }),
  });
  assert.equal(fakeUpload.status, 400);

  // Valid clinical attachment > 3 MB (4 MB PDF) succeeds under 50 MB clinical limit
  const bigPdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n'),
    Buffer.alloc(4 * 1024 * 1024, 0x20),
  ]);
  const bigNoteUpload = await fetch(`${baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${medicoToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: 'tomografia-4mb.pdf',
      mimeType: 'application/pdf',
      dataBase64: bigPdf.toString('base64'),
      categoria: 'nota',
    }),
  });
  assert.equal(bigNoteUpload.status, 201);
  const bigNoteJson = await bigNoteUpload.json();
  assert.equal(bigNoteJson.size_bytes, bigPdf.length);

  // Clinic logo remains capped at 3 MB
  const bigPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(4 * 1024 * 1024, 0x00),
  ]);
  const bigLogoUpload = await fetch(`${baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: 'logo-pesado.png',
      mimeType: 'image/png',
      dataBase64: bigPng.toString('base64'),
      categoria: 'clinica_logo',
    }),
  });
  assert.equal(bigLogoUpload.status, 400);
  const bigLogoErr = await bigLogoUpload.json();
  assert.match(bigLogoErr.error, /3 MB/);

  // Valid backup via VACUUM INTO + SHA-256 + Audit chain verification
  const bakRes = await fetch(`${baseUrl}/api/admin/backups/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(bakRes.status, 201);
  const bakData = await bakRes.json();
  assert.ok(bakData.backup?.sha256);

  const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(auditRes.status, 200);
  const auditJson = await auditRes.json();
  assert.equal(auditJson.integrity.valid, true);
});

test('Fase 3: Feed .ics protegido con token revocable y rotación', async () => {
  // Public config never leaks calendar_feed_token
  const pubCfgRes = await fetch(`${baseUrl}/api/config/clinica`);
  assert.equal(pubCfgRes.status, 200);
  const pubCfg = await pubCfgRes.json();
  assert.equal(pubCfg.calendar_feed_token, undefined);

  // Admin config DOES include calendar_feed_token
  const adminCfgRes = await fetch(`${baseUrl}/api/config/clinica`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminCfg = await adminCfgRes.json();
  assert.ok(adminCfg.calendar_feed_token?.startsWith('kkcal_'));

  // Missing or invalid token denied
  const noTokFeed = await fetch(`${baseUrl}/api/consultas/feed.ics`);
  assert.equal(noTokFeed.status, 403);

  const badTokFeed = await fetch(`${baseUrl}/api/consultas/feed.ics?token=kkcal_invalid`);
  assert.equal(badTokFeed.status, 403);

  // Valid token returns iCalendar
  const okFeed = await fetch(`${baseUrl}/api/consultas/feed.ics?token=${encodeURIComponent(adminCfg.calendar_feed_token)}`);
  assert.equal(okFeed.status, 200);
  const icsBody = await okFeed.text();
  assert.ok(icsBody.includes('BEGIN:VCALENDAR'));

  // Rotate token revokes previous URL immediately
  const rotateRes = await fetch(`${baseUrl}/api/config/clinica/calendar-token/rotate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(rotateRes.status, 200);
  const { calendar_feed_token: newToken } = await rotateRes.json();
  assert.notEqual(newToken, adminCfg.calendar_feed_token);

  const oldTokenRejected = await fetch(`${baseUrl}/api/consultas/feed.ics?token=${encodeURIComponent(adminCfg.calendar_feed_token)}`);
  assert.equal(oldTokenRejected.status, 403);

  const newTokenOk = await fetch(`${baseUrl}/api/consultas/feed.ics?token=${encodeURIComponent(newToken)}`);
  assert.equal(newTokenOk.status, 200);
});

test('Fase 3: Webhooks Stripe & Mercado Pago con HMAC-SHA256 e idempotencia + Correo transaccional', async () => {
  // Unsigned webhook rejected
  const unsigned = await fetch(`${baseUrl}/api/licencia/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'evt_unsigned', plan: 'ANUAL' }),
  });
  assert.equal(unsigned.status, 401);

  // Signed Stripe webhook accepted & deduplicated
  const ts = Math.floor(Date.now() / 1000);
  const stripePayload = JSON.stringify({
    id: 'evt_stripe_test_1',
    type: 'checkout.session.completed',
    data: { object: { customer_email: 'clinica@test.com', customer_name: 'Clínica Test', metadata: { plan: 'ANUAL' } } },
  });
  const stripeHmac = crypto.createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${stripePayload}`).digest('hex');

  const stripeOk = await fetch(`${baseUrl}/api/licencia/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${stripeHmac}` },
    body: stripePayload,
  });
  assert.equal(stripeOk.status, 200);
  const stripeData = await stripeOk.json();
  assert.equal(stripeData.verified, true);
  assert.equal(stripeData.provider, 'Stripe');

  const stripeReplay = await fetch(`${baseUrl}/api/licencia/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${stripeHmac}` },
    body: stripePayload,
  });
  assert.equal(stripeReplay.status, 200);
  assert.equal((await stripeReplay.json()).duplicate, true);

  // Signed Mercado Pago webhook accepted
  const mpEventId = '99112233';
  const reqId = 'req-mp-abc';
  const mpManifest = `id:${mpEventId};request-id:${reqId};ts:${ts};`;
  const mpHmac = crypto.createHmac('sha256', process.env.MERCADOPAGO_WEBHOOK_SECRET).update(mpManifest).digest('hex');

  const mpOk = await fetch(`${baseUrl}/api/licencia/webhook?data.id=${mpEventId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-request-id': reqId,
      'x-signature': `ts=${ts},v1=${mpHmac}`,
    },
    body: JSON.stringify({ id: 'mp_evt_1', action: 'payment.updated', plan: 'MENSUAL', data: { id: mpEventId } }),
  });
  assert.equal(mpOk.status, 200);
  assert.equal((await mpOk.json()).provider, 'Mercado Pago');

  // Transactional document email endpoint (recepcion sending estado_cuenta)
  const emailRes = await fetch(`${baseUrl}/api/patients/1/enviar-documento`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${recepcionToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ docType: 'estado_cuenta', recipientEmail: 'tutor@ejemplo.com' }),
  });
  assert.equal(emailRes.status, 200);
  const emailData = await emailRes.json();
  assert.equal(emailData.success, true);
  assert.equal(emailData.recipient, 'tutor@ejemplo.com');
});

test('Fase 4: Creación de pacientes sin número de expediente genera código único sin colisiones', async () => {
  const p1Res = await fetch(`${baseUrl}/api/patients`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Paciente Sin Expediente Uno', telefono: '4421112233' }),
  });
  assert.equal(p1Res.status, 201);
  const p1 = await p1Res.json();
  assert.ok(p1.expediente && p1.expediente.startsWith('KK-'));

  const p2Res = await fetch(`${baseUrl}/api/patients`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Paciente Sin Expediente Dos', telefono: '4424445566' }),
  });
  assert.equal(p2Res.status, 201);
  const p2 = await p2Res.json();
  assert.notEqual(p1.expediente, p2.expediente);

  // PUT without expediente preserves existing internal code
  const putRes = await fetch(`${baseUrl}/api/patients/${p1.id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Paciente Sin Expediente Uno Editado', telefono: '4421112233', activo: 1 }),
  });
  assert.equal(putRes.status, 200);
  const updated = await putRes.json();
  assert.equal(updated.expediente, p1.expediente);
});

test('Fase 5: Personalización persiste plantillas de WhatsApp y las conserva en actualizaciones parciales', async () => {
  const customSaludo = 'Buen día {paciente}, te saludamos con cariño desde {clinica}.';
  const customRec = 'Hola {paciente}, te recordamos tu cita hoy a las {hora} con {doctor} en {clinica}.';

  const saveRes = await fetch(`${baseUrl}/api/config/clinica`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nombre_comercial: 'Clínica Dental Prueba',
      whatsapp_tpl_saludo: customSaludo,
      whatsapp_tpl_cita_recordatorio: customRec,
    }),
  });
  assert.equal(saveRes.status, 200);
  const saved = await saveRes.json();
  assert.equal(saved.whatsapp_tpl_saludo, customSaludo);
  assert.equal(saved.whatsapp_tpl_cita_recordatorio, customRec);

  // Actualización parcial sin enviar campos whatsapp_tpl_* debe conservarlos
  const partialRes = await fetch(`${baseUrl}/api/config/clinica`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ eslogan: 'Nuevo Eslogan' }),
  });
  assert.equal(partialRes.status, 200);
  const partial = await partialRes.json();
  assert.equal(partial.eslogan, 'Nuevo Eslogan');
  assert.equal(partial.whatsapp_tpl_saludo, customSaludo);
  assert.equal(partial.whatsapp_tpl_cita_recordatorio, customRec);
});
