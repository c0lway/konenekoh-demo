import 'dotenv/config';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'node:url';
import { createCrmRouter } from './routes/crmLeads.js';
import { createChangelogRouter } from './routes/changelog.js';
import { createKitDownloadRouter } from './routes/kitDownload.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const KEYS_DIR = process.env.VENDOR_CRM_KEYS_DIR || path.join(ROOT_DIR, 'keys');
const RELEASES_DIR = path.join(ROOT_DIR, 'releases');
const CRM_DB_PATH = process.env.VENDOR_CRM_DB_PATH || path.join(KEYS_DIR, 'vendor-crm.db');
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, 'konenekoh-license-private.pem');
const PUBLIC_KEY_PATH = process.env.VENDOR_CRM_PUBLIC_KEY_PATH || path.join(ROOT_DIR, 'server', 'license-public.pem');

if (!fs.existsSync(KEYS_DIR)) {
  fs.mkdirSync(KEYS_DIR, { recursive: true, mode: 0o700 });
}

function ensureEd25519Keypair() {
  if (!fs.existsSync(PRIVATE_KEY_PATH) || !fs.existsSync(PUBLIC_KEY_PATH)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    fs.mkdirSync(path.dirname(PUBLIC_KEY_PATH), { recursive: true });
    fs.writeFileSync(PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });
    fs.writeFileSync(PUBLIC_KEY_PATH, publicKey, { mode: 0o644 });
  }
  return {
    privateKeyPem: fs.readFileSync(PRIVATE_KEY_PATH, 'utf8'),
    publicKeyPem: fs.readFileSync(PUBLIC_KEY_PATH, 'utf8'),
  };
}

ensureEd25519Keypair();

const db = new sqlite3.Database(CRM_DB_PATH);

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function initCrmDb() {
  await dbRun('PRAGMA journal_mode = WAL;');
  await dbRun('PRAGMA foreign_keys = ON;');

  await dbRun(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre_clinica TEXT NOT NULL,
      doctor_titular TEXT NOT NULL,
      email TEXT,
      telefono TEXT,
      ciudad TEXT,
      rfc TEXT,
      notas TEXT,
      estatus TEXT DEFAULT 'activo',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS licencias_emitidas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER NOT NULL,
      codigo TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      fecha_emision TEXT NOT NULL,
      fecha_expiracion TEXT NOT NULL,
      sucursales_max INTEGER DEFAULT 3,
      max_medicos INTEGER DEFAULT 5,
      addon_multi_medicos INTEGER DEFAULT 1,
      monto_mxn REAL DEFAULT 0,
      metodo_pago TEXT DEFAULT 'SPEI',
      referencia_pago TEXT,
      token TEXT NOT NULL,
      notas TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS crm_leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinica_nombre TEXT NOT NULL,
      doctor_nombre TEXT,
      telefono TEXT NOT NULL,
      email TEXT,
      zona TEXT,
      direccion TEXT,
      estatus TEXT DEFAULT 'Nuevo',
      sistema_actual TEXT,
      prioridad TEXT DEFAULT 'Media',
      proxima_accion DATETIME,
      notas_generales TEXT,
      pagina_web TEXT,
      cliente_id INTEGER,
      creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
    )
  `);

  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN cliente_id INTEGER');
  } catch {
    // Column already exists
  }
  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN pagina_web TEXT');
  } catch {
    // Column already exists
  }
  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN google_place_id TEXT');
  } catch {
    // Column already exists
  }
  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN rating REAL');
  } catch {
    // Column already exists
  }
  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN user_ratings_total INTEGER');
  } catch {
    // Column already exists
  }
  try {
    await dbRun('ALTER TABLE crm_leads ADD COLUMN resenas_json TEXT');
  } catch {
    // Column already exists
  }

  await dbRun(`
    CREATE TABLE IF NOT EXISTS crm_interacciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      resultado TEXT NOT NULL,
      fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (lead_id) REFERENCES crm_leads(id) ON DELETE CASCADE
    )
  `);

  await dbRun('CREATE INDEX IF NOT EXISTS idx_crm_leads_telefono ON crm_leads(telefono)');
  await dbRun('CREATE INDEX IF NOT EXISTS idx_crm_leads_estatus ON crm_leads(estatus)');
  await dbRun('CREATE INDEX IF NOT EXISTS idx_crm_interacciones_lead_id ON crm_interacciones(lead_id)');

  await dbRun(`
    CREATE TABLE IF NOT EXISTS release_changelog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL,
      canal TEXT NOT NULL DEFAULT 'pruebas',
      tipo_cambio TEXT NOT NULL DEFAULT 'Nueva función',
      titulo TEXT NOT NULL,
      descripcion TEXT,
      archivos_afectados TEXT,
      migracion_segura INTEGER DEFAULT 1,
      estado TEXT DEFAULT 'En desarrollo',
      notas_despliegue TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const countChangelog = await dbGet('SELECT COUNT(*) as c FROM release_changelog');
  if (!countChangelog || countChangelog.c === 0) {
    const initialChanges = [
      [
        '2.5.2',
        'estable',
        'Instalador',
        'Instalador Windows 10/11 sin falsos positivos de Avast y auto-reparación SQLite',
        'Eliminación de scripts .vbs y bucles ocultos; supervisor puro en Node.js (deploy/supervisor.mjs), verificación de sqlite3 con Node v22 portable si hace falta y corrección de ruta .env.',
        'deploy/Instalar-KoneneKoh-Windows.ps1, deploy/supervisor.mjs, deploy/setup-env.mjs',
        1,
        'Publicado',
        'Compatible con actualizaciones sin borrar server/konenekoh.db.',
      ],
      [
        '2.5.2',
        'pruebas',
        'Nueva función',
        'Actualizaciones remotas en 1 clic por canal Pruebas (Tailscale) y Estable (GitHub)',
        'Endpoints /api/licencia/updates/check y /apply-remote con firma Ed25519, respaldo automático pre_actualizacion antes de escribir archivos y reinicio automático supervisado.',
        'server/index.js, scripts/crear-actualizacion.mjs, src/components/Licencia/LicenciaAdminModal.tsx',
        1,
        'En pruebas',
        'Probar primero en canal pruebas (Mac Tailscale) antes de subir release a GitHub.',
      ],
      [
        '2.5.2',
        'desarrollo',
        'Seguridad',
        'Protección estricta de bases de datos y archivos clínicos durante actualizaciones',
        'Bloqueo explícito en aplicar-actualizacion.mjs contra .db, .db-wal, .db-shm, .env*, backups, uploads y exclusión total de vendor-crm/ y keys/ de paquetes clientes.',
        'deploy/aplicar-actualizacion.mjs, server/db.js, scripts/package-windows.mjs',
        1,
        'En desarrollo',
        'Ninguna actualización borra expedientes, pagos ni licencias activas en clientes.',
      ],
      [
        '2.5.2',
        'desarrollo',
        'Base de datos',
        'Separación completa de Vendor CRM B2B respecto a instalaciones de clientes',
        'Movido el módulo de prospección y llamadas en frío a vendor-crm (keys/vendor-crm.db) junto con Clientes, Licencias Ed25519 y Control de Cambios.',
        'vendor-crm/server.js, vendor-crm/routes/crmLeads.js, vendor-crm/routes/changelog.js',
        1,
        'En desarrollo',
        'Nunca se empaqueta en KoneneKoh-Windows-Kit ni en archivos .kkupdate.',
      ],
    ];
    for (const row of initialChanges) {
      await dbRun(
        `INSERT INTO release_changelog (
          version, canal, tipo_cambio, titulo, descripcion, archivos_afectados, migracion_segura, estado, notas_despliegue
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row
      );
    }
  }
}

function calculateFutureDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + Number(days));
  return d.toISOString().split('T')[0];
}

function computeDaysRemaining(tipo, fechaExpiracion) {
  if (tipo === 'VITALICIA') return 9999;
  const exp = new Date(`${fechaExpiracion}T23:59:59`);
  return Math.max(0, Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
}

function signEd25519License({
  titular,
  email,
  tipo,
  dias,
  sucursales_max,
  max_medicos,
  addon_multi_medicos,
}) {
  const { privateKeyPem } = ensureEd25519Keypair();
  const cleanTipo = String(tipo || 'ANUAL').toUpperCase();
  const defaultDays =
    cleanTipo === 'DEMO' ? 14
      : cleanTipo === 'MENSUAL' ? 30
      : cleanTipo === 'SEMESTRAL' ? 180
      : cleanTipo === 'VITALICIA' ? 36500
      : 365;
  const durationDays = Number(dias) > 0 ? Number(dias) : defaultDays;

  const fecha_emision = new Date().toISOString().split('T')[0];
  const fecha_expiracion = calculateFutureDate(durationDays);
  const codigo = `KK-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const payload = {
    titular: String(titular || 'Clínica Dental').trim(),
    email: String(email || 'contacto@clinica.com').trim(),
    tipo: cleanTipo,
    fecha_emision,
    fecha_expiracion,
    codigo,
    sucursales_max: Number(sucursales_max) || 1,
    max_medicos: Number(max_medicos) || 1,
    addon_multi_medicos: Boolean(addon_multi_medicos),
    actualizaciones_hasta: fecha_expiracion,
    createdAt: Date.now(),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signatureB64 = crypto
    .sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem)
    .toString('base64url');

  return {
    ...payload,
    token: `KK2.${payloadB64}.${signatureB64}`,
  };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

function isLoopbackIp(ip = '') {
  const clean = ip.replace(/^::ffff:/, '');
  return clean === '127.0.0.1' || clean === '::1';
}

function isTrustedUpdateClientIp(ip = '') {
  if (isLoopbackIp(ip)) return true;
  const clean = ip.replace(/^::ffff:/, '');
  const m = clean.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [, a, b] = m.map(Number);
  // Tailscale CGNAT (100.64.0.0/10) or local LAN private subnets
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 10 || a === 192 && b === 168 || (a === 172 && b >= 16 && b <= 31)) return true;
  return false;
}

function getAuthSecret() {
  if (process.env.VENDOR_CRM_SECRET) return process.env.VENDOR_CRM_SECRET;
  const { privateKeyPem } = ensureEd25519Keypair();
  return crypto.createHash('sha256').update(privateKeyPem).digest('hex');
}

function getConfiguredVendorCredentials() {
  return {
    username: process.env.VENDOR_CRM_USER || 'raguilar',
    password: process.env.VENDOR_CRM_PASS || 'Ab123456',
  };
}

function safeEqualText(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signVendorSessionToken(username) {
  const payload = {
    sub: username,
    role: 'vendor_admin',
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days for mobile/desktop workflow
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
  return `KK_VCRM.${payloadB64}.${sig}`;
}

function verifyVendorSessionToken(token) {
  try {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'KK_VCRM') return null;
    const [, payloadB64, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
    if (!safeEqualText(sig, expectedSig)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload?.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// Network ACL: allow only localhost, Tailscale (100.64.0.0/10) or local LAN
app.use((req, res, next) => {
  const ip = req.socket?.remoteAddress || '';
  if (!isTrustedUpdateClientIp(ip)) {
    return res.status(403).json({ error: 'Acceso permitido solo desde localhost o tu red privada Tailscale.' });
  }
  next();
});

// Login & Auth for Vendor CRM API (keeps /updates/* accessible for clinic clients over Tailscale)
app.post('/api/crm/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const expected = getConfiguredVendorCredentials();
  if (!safeEqualText(String(username || '').trim().toLowerCase(), expected.username.toLowerCase()) ||
      !safeEqualText(String(password || ''), expected.password)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  const token = signVendorSessionToken(expected.username);
  res.json({
    token,
    user: { username: expected.username, nombre: 'Dr. Roberto Aguilar (Vendor CRM)' },
  });
});

app.use('/api/crm', (req, res, next) => {
  if (req.path === '/auth/login') return next();
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const session = verifyVendorSessionToken(bearerToken || queryToken);
  if (!session) {
    return res.status(401).json({ error: 'Sesión requerida para acceder al CRM comercial.' });
  }
  req.vendorUser = session;
  next();
});

app.get('/api/crm/auth/me', (req, res) => {
  res.json({ user: { username: req.vendorUser.sub } });
});

app.use('/api/crm/changelog', createChangelogRouter(db, { rootDir: ROOT_DIR, releasesDir: RELEASES_DIR }));
const crmLeadsRouter = createCrmRouter(db);
app.use('/api/crm', crmLeadsRouter);
app.post('/crm/buscar-prospectos', (req, res, next) => {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const session = verifyVendorSessionToken(bearerToken || queryToken);
  if (!session) {
    return res.status(401).json({ error: 'Sesión requerida para acceder al CRM comercial.' });
  }
  req.vendorUser = session;
  req.url = '/buscar-prospectos';
  return crmLeadsRouter(req, res, next);
});

// Directorio descargable de KoneneKoh-Windows-Kit por red privada Tailscale
app.use('/kit', createKitDownloadRouter({ rootDir: ROOT_DIR, isTrustedClientIp: isTrustedUpdateClientIp }));

// Repositorio de Actualizaciones Firmadas (.kkupdate) para canal pruebas / estable vía Tailscale
app.get('/updates/health', (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  if (!isTrustedUpdateClientIp(ip)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ status: 'ok', service: 'KoneneKoh Updates Feed' });
});

app.get('/updates/:channel/manifest.json', (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  if (!isTrustedUpdateClientIp(ip)) return res.status(403).json({ error: 'Solo red Tailscale o local.' });

  const channel = req.params.channel;
  if (channel !== 'pruebas' && channel !== 'estable') {
    return res.status(404).json({ error: 'Canal no encontrado.' });
  }
  const manifestPath = path.join(RELEASES_DIR, channel, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return res.status(404).json({ error: `No hay versiones publicadas en el canal ${channel}.` });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(manifestPath);
});

app.get('/updates/:channel/:filename', (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  if (!isTrustedUpdateClientIp(ip)) return res.status(403).json({ error: 'Solo red Tailscale o local.' });

  const { channel, filename } = req.params;
  if (channel !== 'pruebas' && channel !== 'estable') {
    return res.status(404).json({ error: 'Canal no encontrado.' });
  }
  const safeName = path.basename(filename);
  if (!safeName.endsWith('.kkupdate') && safeName !== 'manifest.json') {
    return res.status(403).json({ error: 'Archivo no permitido.' });
  }
  const filePath = path.join(RELEASES_DIR, channel, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Paquete de actualización no encontrado.' });
  }
  res.download(filePath, safeName);
});

app.use(express.static(path.join(__dirname, 'public')));
app.get(['/crm', '/crm/'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Vistas locales protegidas por Tailscale/localhost para probar la página web, capturas y presentación PDF
const WEBSITE_DIR = path.join(ROOT_DIR, 'website');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
function redirectIfExactNoSlash(exactPath, targetUrl) {
  return (req, res, next) => {
    const cleanOrig = (req.originalUrl || '').split('?')[0];
    if (cleanOrig === exactPath) {
      const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
      return res.redirect(302, `${targetUrl}${qs}`);
    }
    return next();
  };
}

if (fs.existsSync(WEBSITE_DIR)) {
  app.use('/sitio', redirectIfExactNoSlash('/sitio', '/sitio/'), express.static(WEBSITE_DIR));
}
if (fs.existsSync(path.join(DOCS_DIR, 'capturas'))) {
  app.use('/sitio/capturas', express.static(path.join(DOCS_DIR, 'capturas')));
}
if (fs.existsSync(DIST_DIR)) {
  app.use('/sitio/demo', redirectIfExactNoSlash('/sitio/demo', '/sitio/demo/'), express.static(DIST_DIR));
}
if (fs.existsSync(DOCS_DIR)) {
  app.use('/presentacion', redirectIfExactNoSlash('/presentacion', '/presentacion/'));
  app.get('/presentacion/', (req, res) => {
    res.sendFile(path.join(DOCS_DIR, 'presentacion_konenekoh.html'));
  });
  app.use('/presentacion', express.static(DOCS_DIR));

  app.use('/sitio/presentacion', redirectIfExactNoSlash('/sitio/presentacion', '/sitio/presentacion/'));
  app.get('/sitio/presentacion/', (req, res) => {
    res.sendFile(path.join(DOCS_DIR, 'presentacion_konenekoh.html'));
  });
  app.use('/sitio/presentacion', express.static(DOCS_DIR));
}

// Resumen KPI + Listado completo
app.get('/api/crm/overview', async (req, res) => {
  try {
    const clientes = await dbAll(`
      SELECT c.*,
        (SELECT COUNT(*) FROM licencias_emitidas l WHERE l.cliente_id = c.id) as total_licencias,
        (SELECT l.fecha_expiracion FROM licencias_emitidas l WHERE l.cliente_id = c.id ORDER BY l.id DESC LIMIT 1) as ultima_expiracion,
        (SELECT l.tipo FROM licencias_emitidas l WHERE l.cliente_id = c.id ORDER BY l.id DESC LIMIT 1) as ultimo_tipo,
        (SELECT l.codigo FROM licencias_emitidas l WHERE l.cliente_id = c.id ORDER BY l.id DESC LIMIT 1) as ultimo_codigo,
        (SELECT l.token FROM licencias_emitidas l WHERE l.cliente_id = c.id ORDER BY l.id DESC LIMIT 1) as ultimo_token
      FROM clientes c
      ORDER BY c.id DESC
    `);

    const licencias = await dbAll(`
      SELECT l.*, c.nombre_clinica, c.doctor_titular, c.email, c.telefono
      FROM licencias_emitidas l
      JOIN clientes c ON l.cliente_id = c.id
      ORDER BY l.id DESC
    `);

    const enrichedClientes = clientes.map((c) => {
      const days = c.ultima_expiracion
        ? computeDaysRemaining(c.ultimo_tipo, c.ultima_expiracion)
        : null;
      let estado_licencia = 'SIN_LICENCIA';
      if (days !== null) {
        if (days === 0) estado_licencia = 'VENCIDA';
        else if (days <= 15) estado_licencia = 'POR_VENCER';
        else estado_licencia = 'VIGENTE';
      }
      return { ...c, dias_restantes: days, estado_licencia };
    });

    const enrichedLicencias = licencias.map((l) => {
      const days = computeDaysRemaining(l.tipo, l.fecha_expiracion);
      return {
        ...l,
        dias_restantes: days,
        estado_vigencia: days === 0 ? 'VENCIDA' : days <= 15 ? 'POR_VENCER' : 'VIGENTE',
      };
    });

    const totalIngresos = licencias.reduce((acc, l) => acc + (Number(l.monto_mxn) || 0), 0);

    res.json({
      kpis: {
        total_clientes: enrichedClientes.length,
        vigentes: enrichedClientes.filter((c) => c.estado_licencia === 'VIGENTE').length,
        por_vencer: enrichedClientes.filter((c) => c.estado_licencia === 'POR_VENCER').length,
        vencidas: enrichedClientes.filter((c) => c.estado_licencia === 'VENCIDA').length,
        total_ingresos_mxn: totalIngresos,
      },
      clientes: enrichedClientes,
      licencias: enrichedLicencias,
      paths: {
        dbPath: CRM_DB_PATH,
        privateKeyPath: PRIVATE_KEY_PATH,
        publicKeyPath: PUBLIC_KEY_PATH,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Alta de cliente
app.post('/api/crm/clientes', async (req, res) => {
  try {
    const { nombre_clinica, doctor_titular, email, telefono, ciudad, rfc, notas } = req.body || {};
    if (!nombre_clinica || !doctor_titular) {
      return res.status(400).json({ error: 'Nombre de la clínica y doctor titular son obligatorios.' });
    }
    const result = await dbRun(
      `INSERT INTO clientes (nombre_clinica, doctor_titular, email, telefono, ciudad, rfc, notas)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre_clinica.trim(),
        doctor_titular.trim(),
        (email || '').trim(),
        (telefono || '').trim(),
        (ciudad || '').trim(),
        (rfc || '').trim().toUpperCase(),
        (notas || '').trim(),
      ]
    );
    const created = await dbGet('SELECT * FROM clientes WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Editar cliente
app.put('/api/crm/clientes/:id', async (req, res) => {
  try {
    const { nombre_clinica, doctor_titular, email, telefono, ciudad, rfc, notas, estatus } = req.body || {};
    await dbRun(
      `UPDATE clientes
       SET nombre_clinica = ?, doctor_titular = ?, email = ?, telefono = ?, ciudad = ?, rfc = ?, notas = ?, estatus = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        (nombre_clinica || '').trim(),
        (doctor_titular || '').trim(),
        (email || '').trim(),
        (telefono || '').trim(),
        (ciudad || '').trim(),
        (rfc || '').trim().toUpperCase(),
        (notas || '').trim(),
        estatus || 'activo',
        req.params.id,
      ]
    );
    const updated = await dbGet('SELECT * FROM clientes WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Emitir nueva licencia Ed25519 para un cliente
app.post('/api/crm/licencias/emitir', async (req, res) => {
  try {
    const {
      cliente_id,
      tipo,
      dias,
      sucursales_max,
      max_medicos,
      addon_multi_medicos,
      monto_mxn,
      metodo_pago,
      referencia_pago,
      notas,
    } = req.body || {};

    const cliente = await dbGet('SELECT * FROM clientes WHERE id = ?', [cliente_id]);
    if (!cliente) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    const signed = signEd25519License({
      titular: `${cliente.nombre_clinica} (${cliente.doctor_titular})`,
      email: cliente.email || 'contacto@clinica.com',
      tipo: tipo || 'ANUAL',
      dias,
      sucursales_max: sucursales_max ?? 3,
      max_medicos: max_medicos ?? 5,
      addon_multi_medicos: addon_multi_medicos !== false,
    });

    const ins = await dbRun(
      `INSERT INTO licencias_emitidas (
        cliente_id, codigo, tipo, fecha_emision, fecha_expiracion,
        sucursales_max, max_medicos, addon_multi_medicos,
        monto_mxn, metodo_pago, referencia_pago, token, notas
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cliente.id,
        signed.codigo,
        signed.tipo,
        signed.fecha_emision,
        signed.fecha_expiracion,
        signed.sucursales_max,
        signed.max_medicos,
        signed.addon_multi_medicos ? 1 : 0,
        Number(monto_mxn) || 0,
        metodo_pago || 'SPEI',
        (referencia_pago || '').trim(),
        signed.token,
        (notas || '').trim(),
      ]
    );

    const record = await dbGet('SELECT * FROM licencias_emitidas WHERE id = ?', [ins.lastID]);
    res.status(201).json({ ...record, cliente });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Verificar token KK2...
app.post('/api/crm/licencias/verificar', (req, res) => {
  try {
    const { token } = req.body || {};
    const { publicKeyPem } = ensureEd25519Keypair();
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'KK2') {
      return res.status(400).json({ valid: false, error: 'Formato inválido (debe iniciar con KK2.).' });
    }
    const [, payloadB64, sigB64] = parts;
    const valid = crypto.verify(
      null,
      Buffer.from(payloadB64, 'utf8'),
      publicKeyPem,
      Buffer.from(sigB64, 'base64url')
    );
    if (!valid) {
      return res.json({ valid: false, error: 'Firma Ed25519 inválida o licencia alterada.' });
    }
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const days = computeDaysRemaining(payload.tipo, payload.fecha_expiracion);
    res.json({ valid: true, dias_restantes: days, vigente: days > 0, payload });
  } catch (err) {
    res.status(400).json({ valid: false, error: err.message });
  }
});

// Descargar copia de seguridad de la base CRM (para migración)
app.get('/api/crm/backup', (req, res) => {
  if (!fs.existsSync(CRM_DB_PATH)) {
    return res.status(404).json({ error: 'Base de datos CRM no encontrada.' });
  }
  const stamp = new Date().toISOString().split('T')[0];
  res.download(CRM_DB_PATH, `konenekoh-vendor-crm-${stamp}.db`);
});

function getMacTailscaleIp() {
  for (const bin of ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale']) {
    try {
      const raw = execSync(`"${bin}" status --json`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const parsed = JSON.parse(raw);
      const ip = (parsed.TailscaleIPs || []).find((x) => !x.includes(':'));
      if (ip) return ip;
    } catch {}
  }
  return null;
}

const PORT = Number(process.env.CRM_PORT) || 5050;
const HOST = process.env.CRM_HOST || '0.0.0.0';
const dbReady = initCrmDb();

export { app, db, dbReady, initCrmDb };

if (process.env.KONENEKOH_NO_LISTEN !== '1') {
  dbReady.then(() => {
    app.listen(PORT, HOST, () => {
      const tsIp = getMacTailscaleIp();
      console.log(`\n============================================================`);
      console.log(`  KoneneKoh Vendor CRM (Prospección + Licencias) activo en:`);
      console.log(`  -> CRM Local Mac : http://127.0.0.1:${PORT}/crm`);
      if (tsIp) {
        console.log(`  -> CRM Tailscale : http://${tsIp}:${PORT}/crm`);
        console.log(`  -> Sitio Local TS: http://${tsIp}:${PORT}/sitio/`);
        console.log(`  -> Presentación  : http://${tsIp}:${PORT}/presentacion/`);
        console.log(`  -> Kit Windows TS: http://${tsIp}:${PORT}/kit`);
        console.log(`  -> Feed Pruebas  : http://${tsIp}:${PORT}/updates/pruebas/manifest.json`);
      }
      console.log(`  Base de datos    : ${CRM_DB_PATH}`);
      console.log(`============================================================\n`);
    });
  });
}
