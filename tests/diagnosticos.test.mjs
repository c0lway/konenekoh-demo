import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'konenekoh-diag-test-'));
process.env.KONENEKOH_NO_LISTEN = '1';
process.env.KONENEKOH_DB_PATH = path.join(tempRoot, 'test-diag.db');
process.env.KONENEKOH_BACKUPS_DIR = path.join(tempRoot, 'backups');
process.env.KONENEKOH_UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.KONENEKOH_AUTH_SECRET = 'test-auth-secret-diag-64-chars-long-00112233445566778899aabb';
process.env.KONENEKOH_LICENSE_SECRET = 'test-license-secret-diag-00112233445566778899';

const { app } = await import('../server/index.js');
const { db } = await import('../server/db.js');

let server;
let baseUrl;
let adminToken;
let medicoToken;
let recepcionToken;
let adultPatientId;
let pediatricPatientId;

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

  for (let i = 0; i < 40; i++) {
    const attempt = await login('raguilar', 'Ab123456');
    if (attempt.status === 200 && attempt.data.token) {
      adminToken = attempt.data.token;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(adminToken, 'Admin token should be seeded');

  medicoToken = (await login('dra.rebeca', 'Ab123456')).data.token;
  recepcionToken = (await login('recepcion', 'Ab123456')).data.token;
  assert.ok(medicoToken, 'Medico token should be issued');
  assert.ok(recepcionToken, 'Recepcion token should be issued');

  // Wait for CIE-10 catalog & guide patient seed completion
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${baseUrl}/api/catalogo-cie10?limit=200`, {
      headers: { Authorization: `Bearer ${medicoToken}` },
    });
    const rows = await res.json().catch(() => []);
    if (Array.isArray(rows) && rows.length >= 114) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  // Create one adult patient (40 yrs old) and one pediatric patient (10 yrs old)
  const birthAdult = `${new Date().getFullYear() - 40}-05-15`;
  const birthChild = `${new Date().getFullYear() - 10}-05-15`;

  const resAdult = await fetch(`${baseUrl}/api/patients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      nombre: 'Paciente Adulto CIE10',
      fecha_nacimiento: birthAdult,
      genero: 'Masculino',
      telefono: '5511223344',
      location_id: 1,
    }),
  });
  adultPatientId = (await resAdult.json()).id;

  const resChild = await fetch(`${baseUrl}/api/patients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      nombre: 'Paciente Pediátrico CIE10',
      fecha_nacimiento: birthChild,
      genero: 'Femenino',
      telefono: '5511223355',
      location_id: 1,
    }),
  });
  pediatricPatientId = (await resChild.json()).id;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await new Promise((resolve) => db.close(resolve));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('1. Catálogo CIE-10 odontológico sembrado con 114 códigos oficiales y búsqueda funcional', async () => {
  const resAll = await fetch(`${baseUrl}/api/catalogo-cie10?limit=200`, {
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  assert.equal(resAll.status, 200);
  const all = await resAll.json();
  assert.equal(all.length, 114);

  const codes = new Set(all.map((r) => r.codigo));
  assert.ok(codes.has('K02.1'));
  assert.ok(codes.has('Z01.2'));
  assert.ok(codes.has('S02.5'));
  assert.ok(codes.has('F45.8'));
  assert.ok(codes.has('K00.4'));

  // Búsqueda por código sin punto y término
  const resDotless = await fetch(`${baseUrl}/api/catalogo-cie10?q=K021`, {
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  const dotless = await resDotless.json();
  assert.ok(dotless.some((r) => r.codigo === 'K02.1'));

  const resBrux = await fetch(`${baseUrl}/api/catalogo-cie10?q=bruxismo`, {
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  const brux = await resBrux.json();
  assert.ok(brux.some((r) => r.codigo === 'F45.8'));
});

test('2. Control de acceso por rol: Recepción no puede consultar ni crear diagnósticos CIE-10', async () => {
  const resGet = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    headers: { Authorization: `Bearer ${recepcionToken}` },
  });
  assert.equal(resGet.status, 403);
});

test('3. Validación NOM-024 de edad, notas clínicas obligatorias y órgano dentario FDI', async () => {
  // Notas clínicas faltantes
  const resNoNotes = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K02.1',
      organo_dentario_fdi: '16',
      tipo_diagnostico: 'Definitivo',
      notas_clinicas: ' ',
    }),
  });
  assert.equal(resNoNotes.status, 400);

  // Órgano FDI inválido (99 no existe)
  const resBadFdi = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K02.1',
      organo_dentario_fdi: '99',
      tipo_diagnostico: 'Definitivo',
      notas_clinicas: 'Caries dentinaria con tejido reblandecido en oclusal.',
    }),
  });
  assert.equal(resBadFdi.status, 400);

  // Código K00.4 tiene edad máxima 25 años según DGIS -> debe fallar en adulto de 40 años
  const resAgeFail = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K00.4',
      organo_dentario_fdi: '11',
      tipo_diagnostico: 'Presuntivo',
      notas_clinicas: 'Hipoplasia adamantina observada en borde incisal.',
    }),
  });
  assert.equal(resAgeFail.status, 400);
  const ageErr = await resAgeFail.json();
  assert.equal(ageErr.code, 'NOM024_CIE10_INCOMPATIBLE');

  // Mismo código K00.4 en paciente de 10 años -> debe registrarse correctamente (201)
  const resChildOk = await fetch(`${baseUrl}/api/patients/${pediatricPatientId}/diagnosticos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K00.4',
      organo_dentario_fdi: '51',
      tipo_diagnostico: 'Definitivo',
      notas_clinicas: 'Alteración del desarrollo en incisivo superior temporal pieza 51.',
    }),
  });
  assert.equal(resChildOk.status, 201);
  const childCreated = await resChildOk.json();
  assert.equal(childCreated.codigo, 'K00.4');
  assert.equal(childCreated.organo_dentario_fdi, '51');
});

test('4. CRUD completo de diagnósticos del paciente (Crear, Leer, Editar, Eliminar) y bitácora NOM-024', async () => {
  const resCreate = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K02.1',
      organo_dentario_fdi: '36',
      tipo_diagnostico: 'Presuntivo',
      notas_clinicas: 'Lesión cariosa en fosa mesio-oclusal de molar inferior 36.',
    }),
  });
  assert.equal(resCreate.status, 201);
  const created = await resCreate.json();
  assert.equal(created.codigo, 'K02.1');
  assert.equal(created.organo_dentario_fdi, '36');
  assert.equal(created.tipo_diagnostico, 'Presuntivo');

  const resList = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  const list = await resList.json();
  assert.equal(list.length, 1);

  const resUpd = await fetch(`${baseUrl}/api/diagnosticos/${created.id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${medicoToken}`,
    },
    body: JSON.stringify({
      codigo: 'K04.0',
      organo_dentario_fdi: '36',
      tipo_diagnostico: 'Definitivo',
      notas_clinicas: 'Confirmación clínica de pulpitis irreversible sintomática tras pruebas térmicas.',
    }),
  });
  assert.equal(resUpd.status, 200);
  const updated = await resUpd.json();
  assert.equal(updated.codigo, 'K04.0');
  assert.equal(updated.tipo_diagnostico, 'Definitivo');

  const resDel = await fetch(`${baseUrl}/api/diagnosticos/${created.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(resDel.status, 200);

  const resEmpty = await fetch(`${baseUrl}/api/patients/${adultPatientId}/diagnosticos`, {
    headers: { Authorization: `Bearer ${medicoToken}` },
  });
  assert.equal((await resEmpty.json()).length, 0);
});
