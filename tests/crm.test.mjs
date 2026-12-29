import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'konenekoh-vendor-crm-test-'));
process.env.KONENEKOH_NO_LISTEN = '1';
process.env.VENDOR_CRM_KEYS_DIR = path.join(tempRoot, 'keys');
process.env.VENDOR_CRM_DB_PATH = path.join(tempRoot, 'keys', 'vendor-crm.db');
process.env.VENDOR_CRM_PUBLIC_KEY_PATH = path.join(tempRoot, 'public-lic.pem');
process.env.VENDOR_CRM_USER = 'raguilar';
process.env.VENDOR_CRM_PASS = 'Ab123456';

const { app, db, dbReady } = await import('../vendor-crm/server.js');

let server;
let baseUrl;
let token;

before(async () => {
  await dbReady;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const loginRes = await fetch(`${baseUrl}/api/crm/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'raguilar', password: 'Ab123456' }),
  });
  const loginData = await loginRes.json();
  assert.equal(loginRes.status, 200);
  token = loginData.token;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await new Promise((resolve) => db.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('Vendor CRM protege endpoints sin token y sirve vista HTML en /crm', async () => {
  const unauth = await fetch(`${baseUrl}/api/crm/leads`);
  assert.equal(unauth.status, 401);

  const htmlRes = await fetch(`${baseUrl}/crm`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /CRM Prospección/);
});

test('Vendor CRM Importación CSV limpia teléfonos no numéricos, omite duplicados y valida filas', async () => {
  const csv = [
    'clinica_nombre,doctor_nombre,telefono,estatus,proxima_accion',
    '"Clinica Norte","Dr. Uno"," (442) 237-1299 ","Nuevo","2025-01-10T10:00"',
    '"Clinica Norte Dup","Dr. Dos","442 237 1299","Nuevo",""',
    '"Clinica Tel Malo","Dr. Tres","123-abc","Nuevo",""',
    '"Clinica Cerrada","Dra. Cuatro","+52 (55) 8765-4321","Cerrado",""',
  ].join('\n');

  const resImport = await fetch(`${baseUrl}/api/crm/leads/import`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'text/csv; charset=utf-8',
    },
    body: csv,
  });
  assert.equal(resImport.status, 200);
  const importData = await resImport.json();
  assert.equal(importData.insertados, 2);
  assert.equal(importData.omitidos_duplicados, 1);
  assert.equal(importData.errores.length, 1);

  const resLeads = await fetch(`${baseUrl}/api/crm/leads`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const leads = await resLeads.json();
  assert.equal(leads.length, 2);

  const clinicaNorte = leads.find((l) => l.clinica_nombre === 'Clinica Norte');
  const clinicaCerrada = leads.find((l) => l.clinica_nombre === 'Clinica Cerrada');
  assert.equal(clinicaNorte.telefono, '4422371299');
  assert.equal(clinicaCerrada.telefono, '525587654321');
});

test('Vendor CRM KPIs ($1,500 MRR), interacciones, conversión a cliente y emisión de licencia KK2', async () => {
  const resKpis = await fetch(`${baseUrl}/api/crm/kpis`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const kpis = await resKpis.json();
  assert.equal(kpis.total_leads, 2);
  assert.equal(kpis.nuevos_por_llamar, 1);
  assert.equal(kpis.cerrados, 1);
  assert.equal(kpis.mrr_proyectado, 1500);
  assert.equal(kpis.pendientes_hoy, 1);

  const resPending = await fetch(`${baseUrl}/api/crm/leads?pendientes_hoy=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const pendingLeads = await resPending.json();
  assert.equal(pendingLeads.length, 1);
  const leadId = pendingLeads[0].id;

  const resInt = await fetch(`${baseUrl}/api/crm/leads/${leadId}/interacciones`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tipo: 'Llamada', resultado: 'Aceptó suscripción anual' }),
  });
  assert.equal(resInt.status, 201);

  // Convert lead to official client & emit Ed25519 license
  const resConvert = await fetch(`${baseUrl}/api/crm/leads/${leadId}/convertir`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(resConvert.status, 201);
  const convData = await resConvert.json();
  assert.ok(convData.cliente.id > 0);
  assert.equal(convData.lead.estatus, 'Cerrado');

  const resLic = await fetch(`${baseUrl}/api/crm/licencias/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      cliente_id: convData.cliente.id,
      tipo: 'ANUAL',
      dias: 365,
      sucursales_max: 2,
      max_medicos: 5,
      addon_multi_medicos: true,
      monto_mxn: 14900,
      metodo_pago: 'SPEI',
      referencia_pago: 'SPEI-001',
    }),
  });
  assert.equal(resLic.status, 201);
  const licData = await resLic.json();
  assert.ok(licData.token.startsWith('KK2.'));

  const resTpl = await fetch(`${baseUrl}/api/crm/leads/template`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(resTpl.status, 200);
  assert.match(await resTpl.text(), /clinica_nombre,doctor_nombre,telefono/);
});

test('Vendor CRM Control de Cambios y Versiones (release_changelog)', async () => {
  const resList = await fetch(`${baseUrl}/api/crm/changelog`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(resList.status, 200);
  const initial = await resList.json();
  assert.ok(initial.items.length >= 1);
  assert.ok(initial.currentCodeVersion);

  const resCreate = await fetch(`${baseUrl}/api/crm/changelog`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version: '2.5.3',
      canal: 'pruebas',
      tipo_cambio: 'Nueva función',
      titulo: 'Receta horizontal mejorada',
      descripcion: 'Ajuste de márgenes en impresión carta.',
      archivos_afectados: 'src/components/Recetas/RecetasModule.tsx',
      migracion_segura: true,
      estado: 'En pruebas',
    }),
  });
  assert.equal(resCreate.status, 201);
  const created = await resCreate.json();
  assert.equal(created.version, '2.5.3');
  assert.equal(created.migracion_segura, 1);

  const resPromote = await fetch(`${baseUrl}/api/crm/changelog/${created.id}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ canal: 'estable', estado: 'Publicado' }),
  });
  assert.equal(resPromote.status, 200);
  const promoted = await resPromote.json();
  assert.equal(promoted.canal, 'estable');
  assert.equal(promoted.estado, 'Publicado');

  const resDel = await fetch(`${baseUrl}/api/crm/changelog/${created.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(resDel.status, 200);
});

test('Directorio /kit sirve KoneneKoh-Windows-Kit y bloquea path traversal', async () => {
  const dirRes = await fetch(`${baseUrl}/kit`);
  assert.equal(dirRes.status, 200);
  const html = await dirRes.text();
  assert.match(html, /KoneneKoh-Windows-Kit\.zip/);

  const batRes = await fetch(`${baseUrl}/kit/files/Instalar-KoneneKoh.bat`);
  assert.equal(batRes.status, 200);
  const batText = await batRes.text();
  assert.match(batText, /Instalar-KoneneKoh-Windows\.ps1/);

  const travRes = await fetch(`${baseUrl}/kit/files/../../.env`);
  assert.ok(travRes.status === 404 || travRes.status === 403);
});
