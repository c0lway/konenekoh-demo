import './loadEnv.js';

import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { db, initDatabase } from './db.js';
import { getInstalledVersion, compareVersions } from './version.js';
import {
  getCurrentLicenseStatus,
  activateLicenseToken,
  generateLicenseToken,
  processLicenseRenewal,
  verifyLicenseToken,
  calculateFutureDate,
  getLicensePublicKeyPem
} from './licenseEngine.js';
import { verifyAndApplyUpdateBundle } from '../deploy/aplicar-actualizacion.mjs';
import {
  hashPassword,
  verifyPassword,
  generateAuthToken,
  verifyAuthToken,
  extractTokenFromRequest,
  loginRateLimiter,
  recordFailedLogin,
  clearLoginAttempts,
  securityHeadersMiddleware,
  buildCorsOptions,
  createAuthMiddlewares
} from './security.js';
import {
  logAudit,
  saveClinicalUpload,
  resolveClinicalUploadPath,
  createSqliteBackup,
  startBackupScheduler
} from './compliance.js';
import { createLocationsRouter } from './routes/locations.js';
import { createTratamientosRouter } from './routes/tratamientos.js';
import { createRecetasRouter } from './routes/recetas.js';
import { createNotasRouter } from './routes/notas.js';
import { createDiagnosticosRouter } from './routes/diagnosticos.js';
import { createComplianceRouter } from './routes/compliance.js';
import {
  generateCalendarFeedToken,
  safeCompareText,
  verifyPaymentWebhook,
  createProviderCheckout,
  resolveMercadoPagoPayment,
  getPaymentGatewaysStatus,
  getEmailProviderStatus,
  sendTransactionalEmail,
  buildClinicalDocumentEmail
} from './integrations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
const PORT = process.env.PORT || 5001;

app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));
// Permitir hasta 50 MB binarios en Base64 (~67 MB JSON) exclusivamente para cargas de archivos clínicos
app.use('/api/uploads', express.json({ limit: '75mb' }));
app.use(express.json({
  limit: '15mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

// Initialize SQLite database & automatic backup scheduler (skipped auto-timer during test harness)
initDatabase();
const backupScheduleConfig = process.env.KONENEKOH_NO_LISTEN === '1'
  ? { intervalHours: 24, retentionCount: 14 }
  : startBackupScheduler(db);

const { requireAuth, requireRoles } = createAuthMiddlewares(db);

// Endpoint público de estado del servidor (Monitoreo / Healthcheck)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'KoneneKoh Smile Maker API',
    timestamp: new Date().toISOString()
  });
});

// Gate global de autenticación para rutas /api/* (salvo rutas públicas explícitas)
const PUBLIC_API_ROUTES = new Set([
  'POST /api/auth/login',
  'GET /api/config/clinica',
  'GET /api/health',
  'POST /api/licencia/webhook',
  'GET /api/consultas/feed.ics'
]);

app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  // GET /api/uploads/:file maneja su propia autorización por categoría (logo público vs anexos clínicos)
  if (req.method.toUpperCase() === 'GET' && req.path.startsWith('/api/uploads/')) {
    return next();
  }
  const routeKey = `${req.method.toUpperCase()} ${req.path}`;
  if (PUBLIC_API_ROUTES.has(routeKey)) {
    return next();
  }
  return requireAuth(req, res, next);
});

// --- MIDDLEWARE DE CONTROL DE LICENCIAS (MODO SOLO LECTURA) ---
function requireActiveLicense(req, res, next) {
  getCurrentLicenseStatus((err, status) => {
    if (err) {
      console.error('Error verificando licencia:', err);
      return res.status(500).json({ error: 'Error al verificar estado de la licencia.' });
    }
    if (!status.valid || status.isReadOnly) {
      return res.status(403).json({
        error: 'LICENCIA_EXPIRADA',
        message: status.reason || 'Tu licencia no está activa o ha vencido. El sistema se encuentra en Modo Consulta (Solo Lectura). Puedes revisar el historial clínico de tus pacientes o exportar tus datos, pero para registrar nuevos pacientes o agendar nuevas consultas se requiere una licencia activa.',
        isReadOnly: true,
        daysRemaining: status.daysRemaining || 0,
        fecha_expiracion: status.fecha_expiracion
      });
    }
    next();
  });
}

// --- UBICACIONES / SUCURSALES (Multi-Location) ---
app.use('/api/locations', createLocationsRouter({ db, requireRoles, logAudit }));

// --- DASHBOARD (General y por Ubicación) ---
app.get('/api/dashboard', (req, res) => {
  const { location_id } = req.query;
  const isGlobal = !location_id || location_id === 'all';
  const locId = Number(location_id);
  const today = new Date().toISOString().split('T')[0];

  const locParam = isGlobal ? [] : [locId];

  // 1. KPI Counts: Total Pacientes
  const patientsSql = isGlobal
    ? 'SELECT COUNT(*) as total_pacientes, SUM(CASE WHEN activo = 1 THEN 1 ELSE 0 END) as activos FROM patients'
    : 'SELECT COUNT(*) as total_pacientes, SUM(CASE WHEN activo = 1 THEN 1 ELSE 0 END) as activos FROM patients WHERE location_id = ?';

  db.get(patientsSql, locParam, (err1, patRow) => {
    if (err1) return res.status(500).json({ error: err1.message });

    // 2. Citas de hoy & en atención
    const citasSql = isGlobal
      ? `SELECT 
           COUNT(*) as total_citas_hoy,
           SUM(CASE WHEN estado = 'En atención' THEN 1 ELSE 0 END) as en_atencion,
           SUM(CASE WHEN estado = 'En espera' THEN 1 ELSE 0 END) as en_espera,
           SUM(CASE WHEN estado = 'Completada' THEN 1 ELSE 0 END) as completadas
         FROM consultas WHERE fecha = ?`
      : `SELECT 
           COUNT(*) as total_citas_hoy,
           SUM(CASE WHEN estado = 'En atención' THEN 1 ELSE 0 END) as en_atencion,
           SUM(CASE WHEN estado = 'En espera' THEN 1 ELSE 0 END) as en_espera,
           SUM(CASE WHEN estado = 'Completada' THEN 1 ELSE 0 END) as completadas
         FROM consultas WHERE fecha = ? AND location_id = ?`;
    
    const citasParams = isGlobal ? [today] : [today, locId];

    db.get(citasSql, citasParams, (err2, citaRow) => {
      if (err2) return res.status(500).json({ error: err2.message });

      // 3. Finanzas: Presupuestos & Pagos
      const presSql = isGlobal
        ? 'SELECT COALESCE(SUM(total), 0) as total_presupuestado FROM presupuestos'
        : `SELECT COALESCE(SUM(p.total), 0) as total_presupuestado 
           FROM presupuestos p 
           JOIN patients pt ON p.patient_id = pt.id 
           WHERE pt.location_id = ?`;

      db.get(presSql, locParam, (err3, presRow) => {
        if (err3) return res.status(500).json({ error: err3.message });

        const pagosSql = isGlobal
          ? 'SELECT COALESCE(SUM(monto), 0) as total_pagado FROM pagos'
          : `SELECT COALESCE(SUM(pg.monto), 0) as total_pagado 
             FROM pagos pg 
             JOIN patients pt ON pg.patient_id = pt.id 
             WHERE pt.location_id = ?`;

        db.get(pagosSql, locParam, (err4, pagoRow) => {
          if (err4) return res.status(500).json({ error: err4.message });

          const totalPres = presRow ? presRow.total_presupuestado : 0;
          const totalPag = pagoRow ? pagoRow.total_pagado : 0;
          const saldoPend = Math.max(0, totalPres - totalPag);

          // 4. Citas de hoy con detalle
          const todayListSql = isGlobal
            ? `SELECT c.*, p.nombre as paciente_nombre, p.expediente as paciente_expediente, 
                      p.foto as paciente_foto, p.celular as paciente_celular,
                      l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color
               FROM consultas c
               JOIN patients p ON c.patient_id = p.id
               LEFT JOIN locations l ON c.location_id = l.id
               WHERE c.fecha = ?
               ORDER BY c.hora_inicio ASC`
            : `SELECT c.*, p.nombre as paciente_nombre, p.expediente as paciente_expediente, 
                      p.foto as paciente_foto, p.celular as paciente_celular,
                      l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color
               FROM consultas c
               JOIN patients p ON c.patient_id = p.id
               LEFT JOIN locations l ON c.location_id = l.id
               WHERE c.fecha = ? AND c.location_id = ?
               ORDER BY c.hora_inicio ASC`;

          db.all(todayListSql, citasParams, (err5, todayCitas) => {
            if (err5) return res.status(500).json({ error: err5.message });

            // 5. Comparativa por Sedes (para Dashboard Global o desglose)
            const sedesSql = `
              SELECT 
                l.id, l.nombre, l.codigo, l.color, l.direccion, l.telefono,
                (SELECT COUNT(*) FROM patients WHERE location_id = l.id) as pacientes_count,
                (SELECT COUNT(*) FROM consultas WHERE location_id = l.id AND fecha = ?) as citas_hoy_count,
                (SELECT COALESCE(SUM(p.total), 0) FROM presupuestos p JOIN patients pt ON p.patient_id = pt.id WHERE pt.location_id = l.id) as ingresos_presupuestados,
                (SELECT COALESCE(SUM(pg.monto), 0) FROM pagos pg JOIN patients pt ON pg.patient_id = pt.id WHERE pt.location_id = l.id) as ingresos_cobrados,
                (SELECT COALESCE(SUM(s.cantidad * p.costo), 0) FROM inventario_sedes s JOIN catalogo_productos p ON s.producto_id = p.id WHERE s.location_id = l.id) as valor_inventario,
                (SELECT COUNT(*) FROM inventario_sedes s WHERE s.location_id = l.id AND s.cantidad <= s.stock_minimo) as articulos_bajo_stock
              FROM locations l
              WHERE l.activo = 1
            `;

            db.all(sedesSql, [today], (err6, sedesBreakdown) => {
              if (err6) return res.status(500).json({ error: err6.message });

              // 6. Inventario KPIs
              const invSql = isGlobal
                ? `SELECT 
                     COALESCE(SUM(s.cantidad * p.costo), 0) as valor_inventario,
                     COUNT(DISTINCT s.producto_id) as total_skus,
                     SUM(CASE WHEN s.cantidad <= s.stock_minimo THEN 1 ELSE 0 END) as productos_bajo_stock
                   FROM inventario_sedes s
                   JOIN catalogo_productos p ON s.producto_id = p.id`
                : `SELECT 
                     COALESCE(SUM(s.cantidad * p.costo), 0) as valor_inventario,
                     COUNT(DISTINCT s.producto_id) as total_skus,
                     SUM(CASE WHEN s.cantidad <= s.stock_minimo THEN 1 ELSE 0 END) as productos_bajo_stock
                   FROM inventario_sedes s
                   JOIN catalogo_productos p ON s.producto_id = p.id
                   WHERE s.location_id = ?`;

              db.get(invSql, locParam, (err7, invRow) => {
                res.json({
                  isGlobal,
                  location_id: isGlobal ? 'all' : locId,
                  kpis: {
                    total_pacientes: patRow ? patRow.total_pacientes : 0,
                    pacientes_activos: patRow ? patRow.activos : 0,
                    citas_hoy: citaRow ? citaRow.total_citas_hoy : 0,
                    en_atencion: citaRow ? citaRow.en_atencion : 0,
                    en_espera: citaRow ? citaRow.en_espera : 0,
                    completadas: citaRow ? citaRow.completadas : 0,
                    total_presupuestado: totalPres,
                    total_pagado: totalPag,
                    saldo_pendiente: saldoPend,
                    valor_inventario: invRow ? invRow.valor_inventario : 0,
                    total_skus: invRow ? invRow.total_skus : 0,
                    productos_bajo_stock: invRow ? (invRow.productos_bajo_stock || 0) : 0,
                  },
                  citas_hoy: todayCitas || [],
                  sedes_breakdown: sedesBreakdown || [],
                });
              });
            });
          });
        });
      });
    });
  });
});

// --- PACIENTES ---
app.get('/api/patients', (req, res) => {
  const { search, location_id, doctor_id } = req.query;
  let query = `
    SELECT p.*, 
      l.nombre as location_nombre, 
      l.codigo as location_codigo, 
      l.color as location_color,
      d.nombre as doctor_nombre,
      d.especialidad as doctor_especialidad,
      d.foto as doctor_foto
    FROM patients p
    LEFT JOIN locations l ON p.location_id = l.id
    LEFT JOIN doctors d ON p.doctor_id = d.id
    WHERE 1=1
  `;
  const params = [];

  if (location_id && location_id !== 'all') {
    query += ' AND p.location_id = ?';
    params.push(location_id);
  }

  if (doctor_id && doctor_id !== 'all') {
    query += ' AND p.doctor_id = ?';
    params.push(doctor_id);
  }

  if (search) {
    query += ' AND (p.nombre LIKE ? OR p.expediente LIKE ? OR p.celular LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  query += ' ORDER BY p.id ASC';

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/patients/:id', (req, res) => {
  const sql = `
    SELECT p.*, 
      l.nombre as location_nombre, 
      l.codigo as location_codigo, 
      l.color as location_color,
      d.nombre as doctor_nombre,
      d.especialidad as doctor_especialidad,
      d.foto as doctor_foto
    FROM patients p
    LEFT JOIN locations l ON p.location_id = l.id
    LEFT JOIN doctors d ON p.doctor_id = d.id
    WHERE p.id = ?
  `;
  db.get(sql, [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Paciente no encontrado' });
    res.json(row);
  });
});

app.post('/api/patients', requireActiveLicense, (req, res) => {
  const p = req.body || {};
  if (!String(p.nombre || '').trim()) {
    return res.status(400).json({ error: 'El nombre del paciente es obligatorio.' });
  }
  const cleanExp = String(p.expediente || '').trim();
  const autoExpediente = cleanExp || `KK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const sql = `
    INSERT INTO patients (expediente, nombre, foto, fecha_nacimiento, lugar_nacimiento, calle, num_exterior, num_interior, colonia, municipio, estado, cp, telefono, celular, email, rfc, rfc_activo, genero, peso, talla, somatometria_fecha, activo, padre_tutor, location_id, doctor_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    autoExpediente,
    String(p.nombre).trim(),
    p.foto || '',
    p.fecha_nacimiento || '',
    p.lugar_nacimiento || '',
    p.calle || '',
    p.num_exterior || '',
    p.num_interior || '',
    p.colonia || '',
    p.municipio || '',
    p.estado || '',
    p.cp || '',
    p.telefono || '',
    p.celular || '',
    p.email || '',
    p.rfc || '',
    p.rfc_activo ?? (p.rfc ? 1 : 0),
    p.genero || '',
    p.peso || '',
    p.talla || '',
    p.somatometria_fecha || '',
    p.activo ?? 1,
    p.padre_tutor || '',
    p.location_id || 1,
    p.doctor_id || 1
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const newId = this.lastID;
    
    // Create empty antecedentes record
    db.run('INSERT INTO antecedentes (patient_id) VALUES (?)', [newId]);
    logAudit(db, req, {
      accion: 'PATIENT_CREATE',
      recurso: 'patient',
      recurso_id: newId,
      patient_id: newId,
      detalles: { nombre: p.nombre, expediente: params[0], doctor_id: p.doctor_id || 1 }
    });

    db.get(`
      SELECT p.*, l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color,
             d.nombre as doctor_nombre, d.especialidad as doctor_especialidad, d.foto as doctor_foto
      FROM patients p
      LEFT JOIN locations l ON p.location_id = l.id
      LEFT JOIN doctors d ON p.doctor_id = d.id
      WHERE p.id = ?
    `, [newId], (err2, row) => {
      res.status(201).json(row);
    });
  });
});

app.put('/api/patients/:id', (req, res) => {
  const p = req.body || {};
  const cleanExp = String(p.expediente || '').trim();
  const sql = `
    UPDATE patients SET 
      expediente = COALESCE(NULLIF(?, ''), expediente), nombre = ?, foto = ?, fecha_nacimiento = ?, lugar_nacimiento = ?,
      calle = ?, num_exterior = ?, num_interior = ?, colonia = ?, municipio = ?,
      estado = ?, cp = ?, telefono = ?, celular = ?, email = ?, rfc = ?, rfc_activo = ?,
      genero = ?, peso = ?, talla = ?, somatometria_fecha = ?,
      activo = ?, padre_tutor = ?, location_id = ?, doctor_id = ?
    WHERE id = ?
  `;
  const params = [
    cleanExp, p.nombre, p.foto || '', p.fecha_nacimiento, p.lugar_nacimiento,
    p.calle, p.num_exterior, p.num_interior, p.colonia, p.municipio,
    p.estado, p.cp, p.telefono, p.celular, p.email, p.rfc || '',
    p.rfc_activo !== undefined ? (p.rfc_activo ? 1 : 0) : (p.rfc ? 1 : 0),
    p.genero || '', p.peso || '', p.talla || '', p.somatometria_fecha || '',
    p.activo, p.padre_tutor,
    p.location_id || 1,
    p.doctor_id || 1,
    req.params.id
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'PATIENT_UPDATE',
      recurso: 'patient',
      recurso_id: req.params.id,
      patient_id: Number(req.params.id),
      detalles: { nombre: p.nombre, expediente: p.expediente }
    });
    db.get(`
      SELECT p.*, l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color,
             d.nombre as doctor_nombre, d.especialidad as doctor_especialidad, d.foto as doctor_foto
      FROM patients p
      LEFT JOIN locations l ON p.location_id = l.id
      LEFT JOIN doctors d ON p.doctor_id = d.id
      WHERE p.id = ?
    `, [req.params.id], (err2, row) => {
      res.json(row);
    });
  });
});

app.delete('/api/patients/:id', requireRoles('admin', 'medico'), (req, res) => {
  db.run('DELETE FROM patients WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'PATIENT_DELETE',
      recurso: 'patient',
      recurso_id: req.params.id,
      patient_id: Number(req.params.id)
    });
    res.json({ success: true, deleted: this.changes });
  });
});

// --- ANTECEDENTES (Restringido a Médico y Administrador) ---
app.get('/api/patients/:id/antecedentes', requireRoles('admin', 'medico'), (req, res) => {
  db.get('SELECT * FROM antecedentes WHERE patient_id = ?', [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'ANTECEDENTES_VIEW',
      recurso: 'antecedentes',
      recurso_id: req.params.id,
      patient_id: Number(req.params.id)
    });
    res.json(row || { patient_id: Number(req.params.id) });
  });
});

app.put('/api/patients/:id/antecedentes', requireRoles('admin', 'medico'), (req, res) => {
  const a = req.body;
  const sql = `
    INSERT INTO antecedentes (patient_id, generales, andrologicos, perinatales, signos_vitales, patologicos, heredo_familiares, no_patologicos, gineco_obstetricos)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(patient_id) DO UPDATE SET
      generales = excluded.generales,
      andrologicos = excluded.andrologicos,
      perinatales = excluded.perinatales,
      signos_vitales = excluded.signos_vitales,
      patologicos = excluded.patologicos,
      heredo_familiares = excluded.heredo_familiares,
      no_patologicos = excluded.no_patologicos,
      gineco_obstetricos = excluded.gineco_obstetricos
  `;
  const params = [
    req.params.id, a.generales, a.andrologicos, a.perinatales, a.signos_vitales,
    a.patologicos, a.heredo_familiares, a.no_patologicos, a.gineco_obstetricos
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'ANTECEDENTES_UPDATE',
      recurso: 'antecedentes',
      recurso_id: req.params.id,
      patient_id: Number(req.params.id)
    });
    res.json({ success: true });
  });
});

// --- PRESUPUESTOS & ODONTOGRAMA (EL NÚCLEO) ---
app.get('/api/patients/:id/presupuestos', (req, res) => {
  const isRecepcion = req.user?.rol === 'recepcion';
  const sql = `
    SELECT p.*, 
      (SELECT COUNT(*) FROM presupuesto_items WHERE presupuesto_id = p.id) as total_items,
      (SELECT dientes_json FROM odontogramas WHERE presupuesto_id = p.id LIMIT 1) as odontograma_json
    FROM presupuestos p
    WHERE p.patient_id = ?
    ORDER BY p.id DESC
  `;
  db.all(sql, [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const sanitized = (rows || []).map((r) => (isRecepcion ? { ...r, odontograma_json: null } : r));
    res.json(sanitized);
  });
});

app.get('/api/presupuestos/:id', (req, res) => {
  const presId = req.params.id;
  const isRecepcion = req.user?.rol === 'recepcion';
  db.get('SELECT * FROM presupuestos WHERE id = ?', [presId], (err, presupuesto) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!presupuesto) return res.status(404).json({ error: 'Presupuesto no encontrado' });

    db.all('SELECT * FROM presupuesto_items WHERE presupuesto_id = ? ORDER BY id ASC', [presId], (err2, items) => {
      if (err2) return res.status(500).json({ error: err2.message });

      if (isRecepcion) {
        return res.json({
          ...presupuesto,
          items: items || [],
          odontograma: null
        });
      }

      db.get('SELECT * FROM odontogramas WHERE presupuesto_id = ? LIMIT 1', [presId], (err3, odonto) => {
        if (err3) return res.status(500).json({ error: err3.message });

        res.json({
          ...presupuesto,
          items: items || [],
          odontograma: odonto ? { ...odonto, dientes: JSON.parse(odonto.dientes_json || '{}') } : null
        });
      });
    });
  });
});

app.post('/api/patients/:id/presupuestos', requireRoles('admin', 'medico'), (req, res) => {
  const patientId = req.params.id;
  const { folio, fecha, titulo, observaciones, total, descuento, estado, tipo_denticion, items, odontograma_data } = req.body;

  const presFolio = folio || `ODO${Math.floor(100 + Math.random() * 900)}`;
  const presFecha = fecha || new Date().toISOString().split('T')[0];

  const presSql = `
    INSERT INTO presupuestos (patient_id, folio, fecha, titulo, observaciones, total, descuento, estado, tipo_denticion)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const presParams = [
    patientId,
    presFolio,
    presFecha,
    titulo || 'Presupuesto Odontológico',
    observaciones || '',
    total || 0,
    descuento || 0,
    estado || 'Presupuestado',
    tipo_denticion || 'mixto'
  ];

  db.run(presSql, presParams, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const presupuestoId = this.lastID;

    // Save items
    if (items && items.length > 0) {
      const itemStmt = db.prepare(`
        INSERT INTO presupuesto_items (presupuesto_id, diente, superficie, tratamiento_id, descripcion, precio_unitario, cantidad, total, estado, color)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      items.forEach(it => {
        itemStmt.run([
          presupuestoId,
          it.diente || null,
          it.superficie || '',
          it.tratamiento_id || null,
          it.descripcion,
          it.precio_unitario,
          it.cantidad || 1,
          it.total,
          it.estado || 'Pendiente',
          it.color || '#ef4444'
        ]);
      });
      itemStmt.finalize();
    }

    // Save odontogram snapshot
    if (odontograma_data) {
      db.run(`
        INSERT INTO odontogramas (presupuesto_id, patient_id, tipo_denticion, dientes_json)
        VALUES (?, ?, ?, ?)
      `, [presupuestoId, patientId, tipo_denticion || 'mixto', JSON.stringify(odontograma_data)]);
    }

    logAudit(db, req, {
      accion: 'PRESUPUESTO_CREATE',
      recurso: 'presupuesto',
      recurso_id: presupuestoId,
      patient_id: Number(patientId),
      detalles: { folio: presFolio, total: total || 0, items_count: items?.length || 0 }
    });

    res.status(201).json({ id: presupuestoId, folio: presFolio, success: true });
  });
});

app.put('/api/presupuestos/:id', requireRoles('admin', 'medico'), (req, res) => {
  const presId = req.params.id;
  const { titulo, observaciones, total, descuento, estado, tipo_denticion, items, odontograma_data } = req.body;

  const updateSql = `
    UPDATE presupuestos SET
      titulo = ?, observaciones = ?, total = ?, descuento = ?, estado = ?, tipo_denticion = ?
    WHERE id = ?
  `;
  db.run(updateSql, [titulo, observaciones, total, descuento, estado, tipo_denticion, presId], function(err) {
    if (err) return res.status(500).json({ error: err.message });

    // Replace items if provided
    if (items) {
      db.run('DELETE FROM presupuesto_items WHERE presupuesto_id = ?', [presId], (errDel) => {
        if (!errDel && items.length > 0) {
          const itemStmt = db.prepare(`
            INSERT INTO presupuesto_items (presupuesto_id, diente, superficie, tratamiento_id, descripcion, precio_unitario, cantidad, total, estado, color)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          items.forEach(it => {
            itemStmt.run([
              presId,
              it.diente || null,
              it.superficie || '',
              it.tratamiento_id || null,
              it.descripcion,
              it.precio_unitario,
              it.cantidad || 1,
              it.total,
              it.estado || 'Pendiente',
              it.color || '#ef4444'
            ]);
          });
          itemStmt.finalize();
        }
      });
    }

    // Update odontogram snapshot if provided
    if (odontograma_data) {
      db.run(`
        UPDATE odontogramas SET dientes_json = ?, tipo_denticion = ? WHERE presupuesto_id = ?
      `, [JSON.stringify(odontograma_data), tipo_denticion, presId]);
    }

    res.json({ success: true });
  });
});

app.delete('/api/presupuestos/:id', requireRoles('admin', 'medico'), (req, res) => {
  db.run('DELETE FROM presupuestos WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// Update single item status (e.g. mark treatment completed)
app.patch('/api/presupuesto-items/:id/status', requireRoles('admin', 'medico'), (req, res) => {
  const { estado } = req.body;
  db.run('UPDATE presupuesto_items SET estado = ? WHERE id = ?', [estado, req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, estado });
  });
});

// --- PAGOS & ESTADO DE CUENTA (Exacto como captura 4) ---
app.get('/api/patients/:id/pagos', (req, res) => {
  const patientId = req.params.id;

  // Calculate Total Presupuestado
  db.get('SELECT COALESCE(SUM(total), 0) as total_presupuestado FROM presupuestos WHERE patient_id = ?', [patientId], (err, presRow) => {
    if (err) return res.status(500).json({ error: err.message });

    // Calculate Total Pagado & Pagos list
    db.all('SELECT * FROM pagos WHERE patient_id = ? ORDER BY fecha DESC, id DESC', [patientId], (err2, pagos) => {
      if (err2) return res.status(500).json({ error: err2.message });

      const totalPresupuestado = presRow ? presRow.total_presupuestado : 0;
      const totalPagado = pagos.reduce((sum, p) => sum + (p.monto || 0), 0);
      const saldo = totalPresupuestado - totalPagado;

      res.json({
        total: totalPresupuestado,
        total_pagado: totalPagado,
        saldo: saldo,
        pagos: pagos
      });
    });
  });
});

app.post('/api/patients/:id/pagos', (req, res) => {
  const patientId = req.params.id;
  const { presupuesto_id, folio_pago, fecha, monto, tipo_pago, notas } = req.body;

  const folio = folio_pago || `PAG-${Math.floor(100 + Math.random() * 900)}`;
  const date = fecha || new Date().toISOString().split('T')[0];

  const sql = `
    INSERT INTO pagos (patient_id, presupuesto_id, folio_pago, fecha, monto, tipo_pago, notas)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `;
  db.run(sql, [patientId, presupuesto_id || null, folio, date, monto, tipo_pago || 'Efectivo', notas || ''], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'PAGO_CREATE',
      recurso: 'pago',
      recurso_id: this.lastID,
      patient_id: Number(patientId),
      detalles: { folio_pago: folio, monto: Number(monto), tipo_pago: tipo_pago || 'Efectivo' }
    });
    res.status(201).json({ id: this.lastID, folio_pago: folio, success: true });
  });
});

app.delete('/api/pagos/:id', requireRoles('admin'), (req, res) => {
  db.get('SELECT * FROM pagos WHERE id = ?', [req.params.id], (errSel, pagoRow) => {
    if (errSel) return res.status(500).json({ error: errSel.message });
    db.run('DELETE FROM pagos WHERE id = ?', [req.params.id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      logAudit(db, req, {
        accion: 'PAGO_DELETE',
        recurso: 'pago',
        recurso_id: req.params.id,
        patient_id: pagoRow?.patient_id || null,
        detalles: pagoRow ? { folio_pago: pagoRow.folio_pago, monto: pagoRow.monto } : null
      });
      res.json({ success: true });
    });
  });
});

// --- PRODUCTOS (Inventario Profesional Multi-Ubicación & General) ---
app.get('/api/catalogos/productos', (req, res) => {
  const { location_id } = req.query;
  const isGlobal = !location_id || location_id === 'all';
  const locId = Number(location_id);

  db.all('SELECT * FROM catalogo_productos ORDER BY categoria, nombre ASC', (err, prods) => {
    if (err) return res.status(500).json({ error: err.message });

    const stockSql = `
      SELECT s.*, l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color
      FROM inventario_sedes s
      JOIN locations l ON s.location_id = l.id
      ORDER BY s.location_id ASC
    `;
    db.all(stockSql, (err2, allStocks) => {
      if (err2 || !allStocks) {
        return res.json(prods);
      }

      // Group stocks by product_id
      const stocksByProd = {};
      allStocks.forEach(st => {
        if (!stocksByProd[st.producto_id]) stocksByProd[st.producto_id] = [];
        stocksByProd[st.producto_id].push(st);
      });

      const result = prods.map(p => {
        const pStocks = stocksByProd[p.id] || [];

        if (!isGlobal) {
          // Specific location view
          const localStock = pStocks.find(s => s.location_id === locId) || {
            cantidad: 0,
            stock_minimo: p.stock_minimo || 5,
            pasillo_gaveta: p.ubicacion,
            location_nombre: '',
            location_codigo: '',
            location_color: ''
          };
          return {
            ...p,
            cantidad: localStock.cantidad,
            stock_minimo: localStock.stock_minimo,
            ubicacion: localStock.pasillo_gaveta || p.ubicacion,
            location_id: locId,
            location_nombre: localStock.location_nombre,
            location_codigo: localStock.location_codigo,
            location_color: localStock.location_color,
            stocks_por_sede: pStocks
          };
        } else {
          // General / Consolidated network view
          const totalStock = pStocks.length > 0
            ? pStocks.reduce((sum, s) => sum + (s.cantidad || 0), 0)
            : p.cantidad;

          const sedesBajoStock = pStocks
            .filter(s => s.cantidad <= s.stock_minimo)
            .map(s => `${s.location_codigo}: ${s.cantidad}/${s.stock_minimo}`);

          return {
            ...p,
            cantidad: totalStock,
            stocks_por_sede: pStocks,
            alerta_bajo_stock: sedesBajoStock.length > 0,
            sedes_bajo_stock: sedesBajoStock
          };
        }
      });

      res.json(result);
    });
  });
});

app.post('/api/catalogos/productos', (req, res) => {
  const p = req.body;
  const targetLocationId = p.location_id ? Number(p.location_id) : 1;
  const initialQty = Number(p.cantidad || 0);

  const sql = `
    INSERT INTO catalogo_productos (codigo, nombre, marca, cantidad, stock_minimo, categoria, proveedor, ubicacion, location_id, costo, utilidad, precio, iva, precio_sin_iva, precio_con_iva)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    p.codigo, p.nombre, p.marca, initialQty, p.stock_minimo ?? 5,
    p.categoria || 'Higiene Dental', p.proveedor || '', p.ubicacion || '', targetLocationId,
    p.costo || 0, p.utilidad || 0, p.precio || 0, p.iva || 0,
    p.precio_sin_iva || 0, p.precio_con_iva || 0
  ];
  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const newId = this.lastID;
    
    // Insert into inventario_sedes for all locations
    db.all('SELECT id FROM locations', (errLocs, locs) => {
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO inventario_sedes (producto_id, location_id, cantidad, stock_minimo, pasillo_gaveta)
        VALUES (?, ?, ?, ?, ?)
      `);
      (locs || [{ id: 1 }, { id: 2 }, { id: 3 }]).forEach(l => {
        const isTarget = l.id === targetLocationId;
        stmt.run([newId, l.id, isTarget ? initialQty : 0, p.stock_minimo ?? 5, isTarget ? p.ubicacion : 'Por asignar']);
      });
      stmt.finalize();
    });

    // Log movement
    db.run(`
      INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, motivo, location_id, usuario)
      VALUES (?, 'Entrada', ?, 'Creación inicial de insumo', ?, ?)
    `, [newId, initialQty, targetLocationId, p.usuario || 'raguilar']);

    res.status(201).json({ id: newId, ...p });
  });
});

app.put('/api/catalogos/productos/:id', (req, res) => {
  const p = req.body;
  const prodId = req.params.id;
  const targetLocationId = p.location_id ? Number(p.location_id) : null;

  const sql = `
    UPDATE catalogo_productos SET
      codigo = ?, nombre = ?, marca = ?,
      categoria = ?, proveedor = ?, ubicacion = ?, costo = ?, utilidad = ?,
      precio = ?, iva = ?, precio_sin_iva = ?, precio_con_iva = ?
    WHERE id = ?
  `;
  const params = [
    p.codigo, p.nombre, p.marca,
    p.categoria, p.proveedor, p.ubicacion, p.costo, p.utilidad,
    p.precio, p.iva, p.precio_sin_iva, p.precio_con_iva,
    prodId
  ];
  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });

    if (targetLocationId) {
      db.run(`
        UPDATE inventario_sedes SET
          stock_minimo = COALESCE(?, stock_minimo),
          pasillo_gaveta = COALESCE(?, pasillo_gaveta)
        WHERE producto_id = ? AND location_id = ?
      `, [p.stock_minimo, p.ubicacion, prodId, targetLocationId]);
    }

    res.json({ success: true });
  });
});

app.post('/api/catalogos/productos/:id/ajustar-stock', (req, res) => {
  const { cantidad_ajuste, tipo, motivo, usuario, location_id } = req.body;
  const prodId = req.params.id;
  const locId = location_id ? Number(location_id) : 1;

  db.get('SELECT cantidad FROM inventario_sedes WHERE producto_id = ? AND location_id = ?', [prodId, locId], (err, row) => {
    let currentQty = row ? row.cantidad : 0;
    let nuevaCantidad = currentQty;

    if (tipo === 'Entrada') {
      nuevaCantidad += Number(cantidad_ajuste);
    } else if (tipo === 'Salida') {
      nuevaCantidad = Math.max(0, currentQty - Number(cantidad_ajuste));
    } else {
      nuevaCantidad = Number(cantidad_ajuste);
    }

    db.run(`
      INSERT INTO inventario_sedes (producto_id, location_id, cantidad)
      VALUES (?, ?, ?)
      ON CONFLICT(producto_id, location_id) DO UPDATE SET cantidad = ?
    `, [prodId, locId, nuevaCantidad, nuevaCantidad], function(err2) {
      if (err2) return res.status(500).json({ error: err2.message });

      // Update total quantity in catalogo_productos
      db.get('SELECT COALESCE(SUM(cantidad), 0) as total FROM inventario_sedes WHERE producto_id = ?', [prodId], (errTotal, totRow) => {
        if (!errTotal && totRow) {
          db.run('UPDATE catalogo_productos SET cantidad = ? WHERE id = ?', [totRow.total, prodId]);
        }
      });

      // Log movement with location_id
      db.run(`
        INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, motivo, usuario, location_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [prodId, tipo || 'Ajuste', Number(cantidad_ajuste), motivo || 'Ajuste de inventario', usuario || 'raguilar', locId]);

      res.json({ success: true, nuevaCantidad, location_id: locId });
    });
  });
});

// Traspaso de insumos entre sucursales
app.post('/api/catalogos/productos/:id/traspaso', (req, res) => {
  const { origen_location_id, destino_location_id, cantidad, motivo, usuario } = req.body;
  const prodId = req.params.id;
  const origenId = Number(origen_location_id);
  const destinoId = Number(destino_location_id);
  const qty = Number(cantidad);

  if (origenId === destinoId) {
    return res.status(400).json({ error: 'La sucursal de origen y destino deben ser distintas.' });
  }
  if (!qty || qty <= 0) {
    return res.status(400).json({ error: 'La cantidad a traspasar debe ser mayor a cero.' });
  }

  db.get('SELECT cantidad FROM inventario_sedes WHERE producto_id = ? AND location_id = ?', [prodId, origenId], (err, origenRow) => {
    if (err) return res.status(500).json({ error: err.message });
    const currentOrigin = origenRow ? origenRow.cantidad : 0;
    if (currentOrigin < qty) {
      return res.status(400).json({ error: `Stock insuficiente en la sucursal de origen. Disponible: ${currentOrigin} unidades.` });
    }

    const newOriginQty = currentOrigin - qty;

    // Deduct from origin
    db.run('UPDATE inventario_sedes SET cantidad = ? WHERE producto_id = ? AND location_id = ?', [newOriginQty, prodId, origenId], (errDed) => {
      if (errDed) return res.status(500).json({ error: errDed.message });

      // Add to destination
      db.run(`
        INSERT INTO inventario_sedes (producto_id, location_id, cantidad)
        VALUES (?, ?, ?)
        ON CONFLICT(producto_id, location_id) DO UPDATE SET cantidad = cantidad + ?
      `, [prodId, destinoId, qty, qty], (errAdd) => {
        if (errAdd) return res.status(500).json({ error: errAdd.message });

        // Log outgoing transfer
        db.run(`
          INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, motivo, usuario, location_id, destino_location_id)
          VALUES (?, 'Traspaso', ?, ?, ?, ?, ?)
        `, [prodId, qty, motivo || 'Traspaso entre sucursales', usuario || 'raguilar', origenId, destinoId]);

        res.json({
          success: true,
          producto_id: prodId,
          origen_location_id: origenId,
          destino_location_id: destinoId,
          cantidad_transferida: qty,
          nuevo_stock_origen: newOriginQty
        });
      });
    });
  });
});

app.get('/api/catalogos/productos/movimientos', (req, res) => {
  const { location_id } = req.query;
  let sql = `
    SELECT m.*, 
      p.nombre as producto_nombre, 
      p.codigo as producto_codigo,
      l.nombre as location_nombre,
      l.codigo as location_codigo,
      l.color as location_color,
      ld.nombre as destino_location_nombre,
      ld.codigo as destino_location_codigo
    FROM movimientos_inventario m
    JOIN catalogo_productos p ON m.producto_id = p.id
    LEFT JOIN locations l ON m.location_id = l.id
    LEFT JOIN locations ld ON m.destino_location_id = ld.id
    WHERE 1=1
  `;
  const params = [];

  if (location_id && location_id !== 'all') {
    sql += ' AND (m.location_id = ? OR m.destino_location_id = ?)';
    params.push(location_id, location_id);
  }

  sql += ' ORDER BY m.id DESC LIMIT 100';

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.delete('/api/catalogos/productos/:id', requireRoles('admin', 'medico'), (req, res) => {
  db.run('DELETE FROM catalogo_productos WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    db.run('DELETE FROM inventario_sedes WHERE producto_id = ?', [req.params.id], () => {});
    res.json({ success: true });
  });
});

// --- CONSULTAS / CITAS & AGENDA EN VISTA DE CALENDARIO ---
// Endpoint iCalendar (.ics) protegido con token secreto revocable para Google Calendar, Apple Calendar o Outlook
app.get('/api/consultas/feed.ics', (req, res) => {
  const { doctor, location_id, token } = req.query;

  db.get(
    'SELECT calendar_feed_token, google_calendar_sync_enabled FROM clinica_config WHERE id = 1',
    (errCfg, cfgRow) => {
      if (errCfg) return res.status(500).send('Error validando configuración de calendario.');
      if (cfgRow && cfgRow.google_calendar_sync_enabled === 0) {
        return res.status(403).send('La sincronización iCalendar está desactivada por el Administrador.');
      }
      const expectedToken = cfgRow?.calendar_feed_token;
      if (!expectedToken || !safeCompareText(expectedToken, String(token || ''))) {
        logAudit(db, req, {
          accion: 'CALENDAR_FEED_DENIED',
          recurso: 'consultas_feed',
          detalles: { reason: expectedToken ? 'INVALID_OR_MISSING_TOKEN' : 'NO_TOKEN_CONFIGURED' }
        });
        return res.status(403).send('Acceso denegado: enlace iCalendar inválido o revocado.');
      }

      let query = `
    SELECT c.*, 
      p.nombre as paciente_nombre, 
      p.expediente as paciente_expediente, 
      p.celular as paciente_celular,
      p.telefono as paciente_telefono,
      l.nombre as location_nombre
    FROM consultas c
    JOIN patients p ON c.patient_id = p.id
    LEFT JOIN locations l ON c.location_id = l.id
    WHERE 1=1
  `;
      const params = [];

      if (doctor) {
        query += ' AND c.doctor LIKE ?';
        params.push(`%${doctor}%`);
      }

      if (location_id && location_id !== 'all') {
        query += ' AND c.location_id = ?';
        params.push(location_id);
      }

      query += ' ORDER BY c.fecha ASC, c.hora_inicio ASC';

      db.all(query, params, (err, rows) => {
        if (err) return res.status(500).send('Error al generar calendario');

        const formatICSDate = (fechaStr, horaStr) => {
          const cleanDate = (fechaStr || '2026-01-01').replace(/-/g, '');
          const cleanTime = (horaStr || '09:00').replace(/:/g, '').padEnd(4, '0') + '00';
          return `${cleanDate}T${cleanTime}`;
        };

        const cleanText = (txt) => {
          if (!txt) return '';
          return String(txt)
            .replace(/\\/g, '\\\\')
            .replace(/;/g, '\\;')
            .replace(/,/g, '\\,')
            .replace(/\n/g, '\\n')
            .trim();
        };

        const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

        const events = (rows || []).map(c => {
          const dtStart = formatICSDate(c.fecha, c.hora_inicio);
          const dtEnd = formatICSDate(c.fecha, c.hora_fin || c.hora_inicio);
          const summary = cleanText(`Cita: ${c.paciente_nombre || 'Paciente'} (${c.motivo || 'Consulta'})`);
          const description = cleanText(
            `Paciente: ${c.paciente_nombre || 'N/A'}\n` +
            `Expediente: ${c.paciente_expediente || 'N/A'}\n` +
            `Doctor: ${c.doctor || 'N/A'}\n` +
            `Sillón: ${c.sillon || 'N/A'}\n` +
            `Estado: ${c.estado || 'Programada'}\n` +
            `Teléfono: ${c.paciente_celular || c.paciente_telefono || 'N/A'}\n` +
            (c.notas ? `Notas: ${c.notas}\n` : '')
          );
          const location = cleanText(c.location_nombre || 'Clínica Dental KoneneKoh');

          return [
            'BEGIN:VEVENT',
            `UID:consulta-${c.id}-${c.fecha}@konenekoh.com`,
            `DTSTAMP:${nowStamp}`,
            `DTSTART:${dtStart}`,
            `DTEND:${dtEnd}`,
            `SUMMARY:${summary}`,
            `DESCRIPTION:${description}`,
            `LOCATION:${location}`,
            `STATUS:${c.estado === 'Cancelada' ? 'CANCELLED' : 'CONFIRMED'}`,
            'END:VEVENT'
          ].join('\r\n');
        });

        const icsContent = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//KoneneKoh Dental Clinic//Agenda Odontológica v1.0//ES',
          'CALSCALE:GREGORIAN',
          'METHOD:PUBLISH',
          'X-WR-CALNAME:Agenda KoneneKoh Dental',
          'X-WR-TIMEZONE:America/Mexico_City',
          ...events,
          'END:VCALENDAR'
        ].join('\r\n');

        res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
        res.setHeader('Content-Disposition', 'inline; filename="agenda-konenekoh.ics"');
        res.send(icsContent);
      });
    }
  );
});

app.get('/api/consultas', (req, res) => {
  const { fecha, start, end, location_id } = req.query;
  let query = `
    SELECT c.*, 
      p.nombre as paciente_nombre, 
      p.expediente as paciente_expediente, 
      p.foto as paciente_foto, 
      p.celular as paciente_celular,
      p.telefono as paciente_telefono,
      l.nombre as location_nombre,
      l.codigo as location_codigo,
      l.color as location_color
    FROM consultas c
    JOIN patients p ON c.patient_id = p.id
    LEFT JOIN locations l ON c.location_id = l.id
    WHERE 1=1
  `;
  const params = [];

  if (location_id && location_id !== 'all') {
    query += ' AND c.location_id = ?';
    params.push(location_id);
  }

  if (fecha) {
    query += ' AND c.fecha = ?';
    params.push(fecha);
  } else if (start && end) {
    query += ' AND c.fecha BETWEEN ? AND ?';
    params.push(start, end);
  }

  query += ' ORDER BY c.fecha ASC, c.hora_inicio ASC';

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/patients/:id/consultas', (req, res) => {
  db.all('SELECT * FROM consultas WHERE patient_id = ? ORDER BY fecha DESC, hora_inicio DESC', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/consultas', requireActiveLicense, (req, res) => {
  const c = req.body;
  const sql = `
    INSERT INTO consultas (patient_id, fecha, hora_inicio, hora_fin, duracion_minutos, motivo, diagnostico, doctor, sillon, location_id, estado, notas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    c.patient_id,
    c.fecha || new Date().toISOString().split('T')[0],
    c.hora_inicio || '09:00',
    c.hora_fin || '09:45',
    c.duracion_minutos || 45,
    c.motivo || 'Consulta y valoración dental',
    c.diagnostico || '',
    c.doctor || 'Dra. Rebeca Aguilar',
    c.sillon || 'Sillón 1 (Pediatría)',
    c.location_id || 1,
    c.estado || 'Programada',
    c.notas || ''
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const newId = this.lastID;
    db.get(`
      SELECT c.*, p.nombre as paciente_nombre, p.expediente as paciente_expediente, p.foto as paciente_foto
      FROM consultas c
      JOIN patients p ON c.patient_id = p.id
      WHERE c.id = ?
    `, [newId], (err2, row) => {
      res.status(201).json(row);
    });
  });
});

app.put('/api/consultas/:id', (req, res) => {
  const c = req.body;
  const sql = `
    UPDATE consultas SET
      fecha = ?, hora_inicio = ?, hora_fin = ?, duracion_minutos = ?,
      motivo = ?, diagnostico = ?, tratamiento_realizado = ?,
      doctor = ?, sillon = ?, estado = ?, notas = ?
    WHERE id = ?
  `;
  const params = [
    c.fecha, c.hora_inicio, c.hora_fin, c.duracion_minutos,
    c.motivo, c.diagnostico, c.tratamiento_realizado || '',
    c.doctor, c.sillon, c.estado, c.notas,
    req.params.id
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.delete('/api/consultas/:id', (req, res) => {
  db.run('DELETE FROM consultas WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- TRATAMIENTOS ---
app.use('/api/catalogos/tratamientos', createTratamientosRouter({ db, requireRoles }));

// --- CONSENTIMIENTOS ---
app.get('/api/patients/:id/consentimientos', requireRoles('admin', 'medico'), (req, res) => {
  db.all('SELECT * FROM consentimientos WHERE patient_id = ? ORDER BY id DESC', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/patients/:id/consentimientos', requireRoles('admin', 'medico'), (req, res) => {
  const { folio, fecha, categoria, detalles, firmado, archivo_url } = req.body;
  const sql = `
    INSERT INTO consentimientos (patient_id, folio, fecha, categoria, detalles, firmado, archivo_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `;
  db.run(sql, [req.params.id, folio, fecha, categoria, detalles || '', firmado ? 1 : 0, archivo_url || null], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'CONSENTIMIENTO_CREATE',
      recurso: 'consentimiento',
      recurso_id: this.lastID,
      patient_id: Number(req.params.id),
      detalles: { folio, categoria, firmado: !!firmado }
    });
    res.status(201).json({ id: this.lastID, success: true });
  });
});

// --- CONFIGURACIÓN DE LA CLÍNICA & LOGOTIPO ---
app.get('/api/config/clinica', (req, res) => {
  const token = extractTokenFromRequest(req);
  const authCheck = token ? verifyAuthToken(token) : { valid: false };
  const canReadFeedToken = Boolean(
    authCheck.valid && (authCheck.payload?.rol === 'admin' || authCheck.payload?.rol === 'medico')
  );

  db.get('SELECT * FROM clinica_config WHERE id = 1', (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) {
      return res.json({
        id: 1,
        nombre_comercial: 'KoneneKoh Smile Maker',
        eslogan: 'Odontopediatría & Ortodoncia Especializada',
        logotipo_url: '',
        direccion: 'Av. Candiles 512, Col. Candiles, Corregidora, Qro. C.P. 76903',
        telefono: '55 6969 3576',
        whatsapp: '55 6969 3576',
        email: 'coldway@hotmail.com',
        sitio_web: 'www.konenekoh.com',
        rfc: 'KSM190520ABC',
        responsable_sanitario: 'Dra. Rebeca Aguilar Ramos',
        cedula_profesional: 'Céd. Prof. 8472910 UNAM',
        registro_ssa: 'Reg. S.S.A. 20-045-QRO',
        nota_pie_presupuesto: 'Este presupuesto tiene una vigencia de 30 días a partir de su emisión. Los costos y procedimientos pueden actualizarse según la evolución clínica del paciente.',
        nota_pie_receta: 'En caso de reacción alérgica o efecto adverso, suspenda el medicamento y comuníquese inmediatamente al consultorio.',
        color_primario: '#06b6d4',
        color_secundario: '#2ec4b6',
        google_calendar_sync_enabled: 1,
        google_calendar_default_reminder: 30,
        google_calendar_default_duration: 45
      });
    }
    if (!canReadFeedToken) {
      const { calendar_feed_token: _, ...publicRow } = row;
      return res.json(publicRow);
    }
    res.json(row);
  });
});

app.post('/api/config/clinica/calendar-token/rotate', requireRoles('admin'), (req, res) => {
  const newToken = generateCalendarFeedToken();
  db.run('UPDATE clinica_config SET calendar_feed_token = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1', [newToken], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    logAudit(db, req, {
      accion: 'CALENDAR_TOKEN_ROTATED',
      recurso: 'clinica_config',
      recurso_id: 1
    });
    res.json({ success: true, calendar_feed_token: newToken });
  });
});

app.get('/api/config/clinica/email-status', requireRoles('admin'), (req, res) => {
  res.json(getEmailProviderStatus());
});

app.post('/api/patients/:id/enviar-documento', requireRoles('admin', 'medico', 'recepcion'), async (req, res) => {
  const patientId = Number(req.params.id);
  const { docType, docId, recipientEmail } = req.body || {};

  if (docType !== 'presupuesto' && docType !== 'estado_cuenta') {
    return res.status(400).json({ error: 'Tipo de documento inválido. Usa presupuesto o estado_cuenta.' });
  }

  try {
    const patient = await new Promise((resolve, reject) =>
      db.get('SELECT * FROM patients WHERE id = ?', [patientId], (e, r) => (e ? reject(e) : resolve(r)))
    );
    if (!patient) return res.status(404).json({ error: 'Paciente no encontrado.' });

    const to = String(recipientEmail || patient.email || '').trim();
    if (!to || !to.includes('@')) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido para el destinatario.' });
    }

    const clinica = await new Promise((resolve) =>
      db.get('SELECT * FROM clinica_config WHERE id = 1', (e, r) => resolve(r || {}))
    );

    let presupuesto = null;
    let items = [];
    let pagosSummary = null;

    if (docType === 'presupuesto') {
      presupuesto = await new Promise((resolve, reject) =>
        db.get('SELECT * FROM presupuestos WHERE id = ? AND patient_id = ?', [Number(docId), patientId], (e, r) => (e ? reject(e) : resolve(r)))
      );
      if (!presupuesto) return res.status(404).json({ error: 'Presupuesto no encontrado.' });
      items = await new Promise((resolve) =>
        db.all('SELECT diente, superficie, descripcion, precio_unitario, cantidad, total FROM presupuesto_items WHERE presupuesto_id = ? ORDER BY id ASC', [presupuesto.id], (e, r) => resolve(r || []))
      );
    } else {
      const presTotalRow = await new Promise((resolve) =>
        db.get('SELECT COALESCE(SUM(total), 0) as total_presupuestado FROM presupuestos WHERE patient_id = ?', [patientId], (e, r) => resolve(r))
      );
      const pagos = await new Promise((resolve) =>
        db.all('SELECT * FROM pagos WHERE patient_id = ? ORDER BY fecha DESC, id DESC', [patientId], (e, r) => resolve(r || []))
      );
      const totalPres = presTotalRow?.total_presupuestado || 0;
      const totalPagado = pagos.reduce((acc, p) => acc + (p.monto || 0), 0);
      pagosSummary = { total: totalPres, total_pagado: totalPagado, saldo: totalPres - totalPagado, pagos };
    }

    const { subject, html, text } = buildClinicalDocumentEmail({ docType, clinica, patient, presupuesto, items, pagosSummary });
    const delivery = await sendTransactionalEmail({ to, subject, html, text });

    db.run(
      `INSERT INTO email_logs (patient_id, doc_type, recipient, subject, mode, status, provider_id, sent_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [patientId, docType, to, subject, delivery.mode, delivery.status, delivery.providerId, req.user?.username || 'system'],
      () => {}
    );

    logAudit(db, req, {
      accion: 'EMAIL_DOC_SENT',
      recurso: 'email',
      recurso_id: delivery.providerId,
      patient_id: patientId,
      detalles: { docType, to, mode: delivery.mode, status: delivery.status }
    });

    res.json({
      success: true,
      mode: delivery.mode,
      status: delivery.status,
      providerId: delivery.providerId,
      recipient: to,
      message: delivery.mode === 'outbox'
        ? `Envío registrado en bitácora para ${to}. Configura RESEND_API_KEY en .env para despacho SMTP/API automático en producción.`
        : `Documento enviado exitosamente por correo a ${to}.`
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Error al enviar el documento por correo.' });
  }
});

app.put('/api/config/clinica', requireRoles('admin'), (req, res) => {
  db.get('SELECT * FROM clinica_config WHERE id = 1', (errCurrent, current) => {
    if (errCurrent) return res.status(500).json({ error: errCurrent.message });
    const cur = current || {};
    const c = req.body;

    const nombre_comercial = c.nombre_comercial !== undefined ? c.nombre_comercial : (cur.nombre_comercial || 'KoneneKoh Smile Maker');
    const eslogan = c.eslogan !== undefined ? c.eslogan : (cur.eslogan || 'Odontopediatría & Ortodoncia Especializada');
    const logotipo_url = c.logotipo_url !== undefined ? c.logotipo_url : (cur.logotipo_url || '');
    const direccion = c.direccion !== undefined ? c.direccion : (cur.direccion || 'Av. Candiles 512, Col. Candiles, Corregidora, Qro. C.P. 76903');
    const telefono = c.telefono !== undefined ? c.telefono : (cur.telefono || '55 6969 3576');
    const whatsapp = c.whatsapp !== undefined ? c.whatsapp : (cur.whatsapp || '55 6969 3576');
    const email = c.email !== undefined ? c.email : (cur.email || 'coldway@hotmail.com');
    const sitio_web = c.sitio_web !== undefined ? c.sitio_web : (cur.sitio_web || 'www.konenekoh.com');
    const rfc = c.rfc !== undefined ? c.rfc : (cur.rfc || 'KSM190520ABC');
    const responsable_sanitario = c.responsable_sanitario !== undefined ? c.responsable_sanitario : (cur.responsable_sanitario || 'Dra. Rebeca Aguilar Ramos');
    const cedula_profesional = c.cedula_profesional !== undefined ? c.cedula_profesional : (cur.cedula_profesional || 'Céd. Prof. 8472910 UNAM');
    const registro_ssa = c.registro_ssa !== undefined ? c.registro_ssa : (cur.registro_ssa || 'Reg. S.S.A. 20-045-QRO');
    const nota_pie_presupuesto = c.nota_pie_presupuesto !== undefined ? c.nota_pie_presupuesto : (cur.nota_pie_presupuesto || 'Este presupuesto tiene una vigencia de 30 días a partir de su emisión. Los costos y procedimientos pueden actualizarse según la evolución clínica del paciente.');
    const nota_pie_receta = c.nota_pie_receta !== undefined ? c.nota_pie_receta : (cur.nota_pie_receta || 'En caso de reacción alérgica o efecto adverso, suspenda el medicamento y comuníquese inmediatamente al consultorio.');
    const whatsapp_tpl_saludo = c.whatsapp_tpl_saludo !== undefined
      ? String(c.whatsapp_tpl_saludo)
      : (cur.whatsapp_tpl_saludo || 'Hola {paciente}, le saludamos de {clinica}.');
    const whatsapp_tpl_cita_recordatorio = c.whatsapp_tpl_cita_recordatorio !== undefined
      ? String(c.whatsapp_tpl_cita_recordatorio)
      : (cur.whatsapp_tpl_cita_recordatorio || 'Hola {paciente}, le recordamos su cita hoy en {clinica} a las {hora} hrs con {doctor}.');
    const whatsapp_tpl_cita_confirmacion = c.whatsapp_tpl_cita_confirmacion !== undefined
      ? String(c.whatsapp_tpl_cita_confirmacion)
      : (cur.whatsapp_tpl_cita_confirmacion || 'Hola {paciente}, le confirmamos su cita en {clinica} el {fecha} a las {hora} hrs con {doctor}.');
    const whatsapp_tpl_presupuesto = c.whatsapp_tpl_presupuesto !== undefined
      ? String(c.whatsapp_tpl_presupuesto)
      : (cur.whatsapp_tpl_presupuesto || 'Hola {paciente}, le compartimos su presupuesto {folio} de {clinica} por un total de ${total} MXN.\n\n{detalle}\nPara dudas o agendar su cita, contáctenos al {telefono}.');
    const color_primario = c.color_primario !== undefined ? c.color_primario : (cur.color_primario || '#06b6d4');
    const color_secundario = c.color_secundario !== undefined ? c.color_secundario : (cur.color_secundario || '#2ec4b6');
    const google_calendar_sync_enabled = c.google_calendar_sync_enabled !== undefined ? (c.google_calendar_sync_enabled ? 1 : 0) : (cur.google_calendar_sync_enabled !== undefined ? cur.google_calendar_sync_enabled : 1);
    const google_calendar_default_reminder = c.google_calendar_default_reminder !== undefined ? Number(c.google_calendar_default_reminder) : (cur.google_calendar_default_reminder || 30);
    const google_calendar_default_duration = c.google_calendar_default_duration !== undefined ? Number(c.google_calendar_default_duration) : (cur.google_calendar_default_duration || 45);

    const sql = `
      INSERT INTO clinica_config (
        id, nombre_comercial, eslogan, logotipo_url, direccion, telefono, whatsapp, email,
        sitio_web, rfc, responsable_sanitario, cedula_profesional, registro_ssa,
        nota_pie_presupuesto, nota_pie_receta,
        whatsapp_tpl_saludo, whatsapp_tpl_cita_recordatorio, whatsapp_tpl_cita_confirmacion, whatsapp_tpl_presupuesto,
        color_primario, color_secundario,
        google_calendar_sync_enabled, google_calendar_default_reminder, google_calendar_default_duration,
        updated_at
      ) VALUES (
        1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP
      )
      ON CONFLICT(id) DO UPDATE SET
        nombre_comercial = excluded.nombre_comercial,
        eslogan = excluded.eslogan,
        logotipo_url = excluded.logotipo_url,
        direccion = excluded.direccion,
        telefono = excluded.telefono,
        whatsapp = excluded.whatsapp,
        email = excluded.email,
        sitio_web = excluded.sitio_web,
        rfc = excluded.rfc,
        responsable_sanitario = excluded.responsable_sanitario,
        cedula_profesional = excluded.cedula_profesional,
        registro_ssa = excluded.registro_ssa,
        nota_pie_presupuesto = excluded.nota_pie_presupuesto,
        nota_pie_receta = excluded.nota_pie_receta,
        whatsapp_tpl_saludo = excluded.whatsapp_tpl_saludo,
        whatsapp_tpl_cita_recordatorio = excluded.whatsapp_tpl_cita_recordatorio,
        whatsapp_tpl_cita_confirmacion = excluded.whatsapp_tpl_cita_confirmacion,
        whatsapp_tpl_presupuesto = excluded.whatsapp_tpl_presupuesto,
        color_primario = excluded.color_primario,
        color_secundario = excluded.color_secundario,
        google_calendar_sync_enabled = excluded.google_calendar_sync_enabled,
        google_calendar_default_reminder = excluded.google_calendar_default_reminder,
        google_calendar_default_duration = excluded.google_calendar_default_duration,
        updated_at = CURRENT_TIMESTAMP
    `;

    const params = [
      nombre_comercial, eslogan, logotipo_url, direccion, telefono, whatsapp, email,
      sitio_web, rfc, responsable_sanitario, cedula_profesional, registro_ssa,
      nota_pie_presupuesto, nota_pie_receta,
      whatsapp_tpl_saludo, whatsapp_tpl_cita_recordatorio, whatsapp_tpl_cita_confirmacion, whatsapp_tpl_presupuesto,
      color_primario, color_secundario,
      google_calendar_sync_enabled, google_calendar_default_reminder, google_calendar_default_duration
    ];

    db.run(sql, params, function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get('SELECT * FROM clinica_config WHERE id = 1', (err2, row) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json(row);
      });
    });
  });
});

// --- MÉDICOS & ESPECIALISTAS (Multi-Doctor, Control de Sillones, Acceso y Membrete) ---
app.get('/api/doctors', (req, res) => {
  const { location_id, only_active } = req.query;
  let sql = `
    SELECT d.*, 
      l.nombre as location_nombre, 
      l.codigo as location_codigo, 
      l.color as location_color,
      l.direccion as location_direccion,
      l.telefono as location_telefono,
      (SELECT COUNT(*) FROM consultas WHERE doctor = d.nombre AND estado != 'Cancelada') as total_citas,
      (SELECT COUNT(*) FROM patients WHERE doctor_id = d.id) as total_pacientes,
      (SELECT username FROM usuarios WHERE doctor_id = d.id LIMIT 1) as username,
      (SELECT id FROM usuarios WHERE doctor_id = d.id LIMIT 1) as user_id
    FROM doctors d
    LEFT JOIN locations l ON d.location_id = l.id
    WHERE 1=1
  `;
  const params = [];
  if (location_id && location_id !== 'all') {
    sql += ' AND d.location_id = ?';
    params.push(location_id);
  }
  if (only_active === '1') {
    sql += ' AND d.activo = 1';
  }
  sql += ' ORDER BY d.activo DESC, d.id ASC';

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/doctors', requireRoles('admin'), requireActiveLicense, (req, res) => {
  const d = req.body;
  if (!d.nombre || !d.especialidad) {
    return res.status(400).json({ error: 'Nombre y especialidad son campos obligatorios.' });
  }

  // Verificar cuota de licencia (Adicional Multi-Médicos)
  getCurrentLicenseStatus((err, status) => {
    if (err || !status.valid || status.isReadOnly) {
      return res.status(403).json({ error: 'LICENCIA_EXPIRADA', message: 'Se requiere una licencia activa para registrar médicos.' });
    }

    db.get('SELECT COUNT(*) as count FROM doctors WHERE activo = 1', (errCount, row) => {
      if (errCount) return res.status(500).json({ error: errCount.message });

      const currentCount = row ? row.count : 0;
      const maxAllowed = status.max_medicos || (status.addon_multi_medicos ? 10 : 1);

      if (currentCount >= maxAllowed) {
        return res.status(403).json({
          error: 'LIMITE_MEDICOS_EXCEDIDO',
          message: `Has alcanzado el límite de especialistas incluidos en tu licencia actual (${maxAllowed} médico activo). Para agregar más médicos a tu clínica y gestionar agendas en paralelo, activa el Adicional Multi-Médicos en Licencia & Facturación.`,
          currentCount,
          maxAllowed,
          requiresAddon: true
        });
      }

      const sql = `
        INSERT INTO doctors (
          nombre, especialidad, cedula, registro_ssa, telefono, whatsapp, email, sillon, 
          location_id, tarifa, horario, foto, membrete_titulo, membrete_eslogan, 
          membrete_color, membrete_logo, membrete_direccion, membrete_nota_pie, activo
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      const isActive = d.activo !== undefined ? (d.activo ? 1 : 0) : 1;
      const params = [
        d.nombre.trim(),
        d.especialidad.trim(),
        d.cedula || '',
        d.registro_ssa || '',
        d.telefono || '',
        d.whatsapp || '',
        d.email || '',
        d.sillon || 'Sillón 1 (Pediatría)',
        d.location_id || 1,
        d.tarifa || '$600 - $1,200',
        d.horario || 'Lunes a Sábado · 09:00 - 18:00',
        d.foto || 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300',
        d.membrete_titulo || '',
        d.membrete_eslogan || '',
        d.membrete_color || '',
        d.membrete_logo || '',
        d.membrete_direccion || '',
        d.membrete_nota_pie || '',
        isActive
      ];

      db.run(sql, params, function(errInsert) {
        if (errInsert) return res.status(500).json({ error: errInsert.message });
        const newId = this.lastID;

        // Si el administrador especificó usuario/contraseña de acceso, crear cuenta vinculada
        const createLinkedUser = () => {
          db.get('SELECT d.*, l.nombre as location_nombre FROM doctors d LEFT JOIN locations l ON d.location_id = l.id WHERE d.id = ?', [newId], (err2, doc) => {
            res.status(201).json(doc);
          });
        };

        if (d.username && d.username.trim()) {
          const cleanUser = d.username.trim().toLowerCase();
          const pass = hashPassword(d.password && d.password.trim() ? d.password.trim() : '1234');
          db.run(
            `INSERT OR IGNORE INTO usuarios (username, password, nombre, email, rol, doctor_id, location_id, avatar, activo)
             VALUES (?, ?, ?, ?, 'medico', ?, ?, ?, ?)`,
            [cleanUser, pass, d.nombre.trim(), d.email || '', newId, d.location_id || 1, d.foto || '', isActive],
            () => createLinkedUser()
          );
        } else {
          createLinkedUser();
        }
      });
    });
  });
});

app.put('/api/doctors/:id', requireRoles('admin'), requireActiveLicense, (req, res) => {
  const d = req.body;
  const isActive = d.activo !== undefined ? (d.activo ? 1 : 0) : 1;
  const sql = `
    UPDATE doctors SET
      nombre = ?, especialidad = ?, cedula = ?, registro_ssa = ?, telefono = ?, whatsapp = ?,
      email = ?, sillon = ?, location_id = ?, tarifa = ?, horario = ?, foto = ?,
      membrete_titulo = ?, membrete_eslogan = ?, membrete_color = ?, membrete_logo = ?,
      membrete_direccion = ?, membrete_nota_pie = ?, activo = ?
    WHERE id = ?
  `;
  const params = [
    d.nombre, d.especialidad, d.cedula || '', d.registro_ssa || '', d.telefono || '', d.whatsapp || '',
    d.email || '', d.sillon || 'Sillón 1', d.location_id || 1, d.tarifa || '', d.horario || '',
    d.foto || '', d.membrete_titulo || '', d.membrete_eslogan || '', d.membrete_color || '',
    d.membrete_logo || '', d.membrete_direccion || '', d.membrete_nota_pie || '',
    isActive, req.params.id
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });

    // Sync linked user account status, branch & profile
    db.run(
      `UPDATE usuarios SET nombre = ?, email = ?, location_id = ?, activo = ? WHERE doctor_id = ?`,
      [d.nombre, d.email || '', d.location_id || 1, isActive, req.params.id],
      () => {
        res.json({ success: true });
      }
    );
  });
});

// Activar / Desactivar médico para bloquear o habilitar acceso y agenda
app.patch('/api/doctors/:id/status', requireRoles('admin'), requireActiveLicense, (req, res) => {
  const { id } = req.params;
  const { activo } = req.body;
  const targetStatus = activo ? 1 : 0;

  const proceedUpdate = () => {
    db.run('UPDATE doctors SET activo = ? WHERE id = ?', [targetStatus, id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Médico no encontrado.' });

      // Bloquear / habilitar acceso al sistema para cuentas médicas vinculadas (nunca bloquear al Administrador)
      db.run("UPDATE usuarios SET activo = ? WHERE doctor_id = ? AND rol != 'admin'", [targetStatus, id], () => {
        logAudit(db, req, {
          accion: 'DOCTOR_STATUS_CHANGE',
          recurso: 'doctor',
          recurso_id: id,
          detalles: { activo: targetStatus }
        });
        res.json({ success: true, id: Number(id), activo: targetStatus });
      });
    });
  };

  if (targetStatus === 1) {
    // Al reactivar, validar que no exceda el cupo de médicos activos en la licencia
    getCurrentLicenseStatus((err, status) => {
      if (err || !status.valid || status.isReadOnly) {
        return res.status(403).json({ error: 'LICENCIA_EXPIRADA', message: 'Se requiere licencia activa.' });
      }
      db.get('SELECT COUNT(*) as count FROM doctors WHERE activo = 1 AND id != ?', [id], (errCount, row) => {
        const currentCount = row ? row.count : 0;
        const maxAllowed = status.max_medicos || (status.addon_multi_medicos ? 10 : 1);
        if (currentCount >= maxAllowed) {
          return res.status(403).json({
            error: 'LIMITE_MEDICOS_EXCEDIDO',
            message: `No puedes activar este médico porque ya tienes ${currentCount}/${maxAllowed} médicos activos permitidos por tu licencia.`,
            requiresAddon: true
          });
        }
        proceedUpdate();
      });
    });
  } else {
    proceedUpdate();
  }
});

// Personalización del Membrete propio del Médico de acuerdo a su sucursal asignada
app.put('/api/doctors/:id/membrete', requireRoles('admin', 'medico'), (req, res) => {
  const { id } = req.params;
  if (req.user?.rol === 'medico' && req.user?.doctor_id && Number(req.user.doctor_id) !== Number(id)) {
    return res.status(403).json({
      error: 'Solo puedes personalizar el membrete de tu propio perfil médico.',
      code: 'FORBIDDEN_DOCTOR_PROFILE'
    });
  }
  const d = req.body;

  const sql = `
    UPDATE doctors SET
      nombre = COALESCE(?, nombre),
      especialidad = COALESCE(?, especialidad),
      cedula = ?,
      registro_ssa = ?,
      telefono = ?,
      whatsapp = ?,
      email = ?,
      membrete_titulo = ?,
      membrete_eslogan = ?,
      membrete_color = ?,
      membrete_logo = ?,
      membrete_direccion = ?,
      membrete_nota_pie = ?
    WHERE id = ?
  `;

  const params = [
    d.nombre || null,
    d.especialidad || null,
    d.cedula || '',
    d.registro_ssa || '',
    d.telefono || '',
    d.whatsapp || '',
    d.email || '',
    d.membrete_titulo || '',
    d.membrete_eslogan || '',
    d.membrete_color || '',
    d.membrete_logo || '',
    d.membrete_direccion || '',
    d.membrete_nota_pie || '',
    id
  ];

  db.run(sql, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (d.nombre || d.email) {
      db.run(
        `UPDATE usuarios SET nombre = COALESCE(?, nombre), email = COALESCE(?, email) WHERE doctor_id = ?`,
        [d.nombre || null, d.email || null, id],
        () => {}
      );
    }
    db.get(`
      SELECT d.*, l.nombre as location_nombre, l.codigo as location_codigo, l.color as location_color,
             l.direccion as location_direccion, l.telefono as location_telefono
      FROM doctors d LEFT JOIN locations l ON d.location_id = l.id WHERE d.id = ?
    `, [id], (errGet, updated) => {
      logAudit(db, req, {
        accion: 'MEMBRETE_UPDATE',
        recurso: 'doctor',
        recurso_id: id,
        detalles: { nombre: d.nombre || updated?.nombre, membrete_titulo: d.membrete_titulo || '' }
      });
      if (errGet || !updated) return res.json({ success: true });
      res.json(updated);
    });
  });
});

app.delete('/api/doctors/:id', requireRoles('admin'), requireActiveLicense, (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM doctors WHERE id = ?', [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    db.run('UPDATE usuarios SET activo = 0 WHERE doctor_id = ?', [id], () => {});
    res.json({ success: true });
  });
});

// Verificación de disponibilidad de consultorio / sillón y doctor al momento de reservar
app.get('/api/doctors/disponibilidad', (req, res) => {
  const { fecha, hora_inicio, hora_fin, doctor, sillon, location_id, exclude_id } = req.query;
  if (!fecha || !hora_inicio || !hora_fin) {
    return res.status(400).json({ error: 'Parámetros fecha, hora_inicio y hora_fin son requeridos.' });
  }

  let sql = `
    SELECT c.*, p.nombre as paciente_nombre
    FROM consultas c
    JOIN patients p ON c.patient_id = p.id
    WHERE c.fecha = ?
      AND c.estado != 'Cancelada'
      AND (c.hora_inicio < ? AND c.hora_fin > ?)
  `;
  const params = [fecha, hora_fin, hora_inicio];

  if (exclude_id) {
    sql += ' AND c.id != ?';
    params.push(exclude_id);
  }

  const conditions = [];
  if (doctor) {
    conditions.push('c.doctor = ?');
    params.push(doctor);
  }
  if (sillon) {
    conditions.push('(c.sillon = ?' + (location_id ? ' AND c.location_id = ?' : '') + ')');
    params.push(sillon);
    if (location_id) params.push(location_id);
  }

  if (conditions.length > 0) {
    sql += ` AND (${conditions.join(' OR ')})`;
  }

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });

    if (!rows || rows.length === 0) {
      return res.json({ disponible: true });
    }

    const conflicto = rows[0];
    const esSillon = conflicto.sillon === sillon;
    const esDoctor = conflicto.doctor === doctor;

    let mensaje = '';
    if (esSillon && esDoctor) {
      mensaje = `El ${sillon} y ${doctor} ya tienen una cita programada con ${conflicto.paciente_nombre} de ${conflicto.hora_inicio} a ${conflicto.hora_fin}.`;
    } else if (esSillon) {
      mensaje = `El consultorio / ${sillon} ya está ocupado en ese horario por ${conflicto.paciente_nombre} (${conflicto.hora_inicio} - ${conflicto.hora_fin}) con ${conflicto.doctor}.`;
    } else {
      mensaje = `${doctor} ya tiene asignada otra consulta con ${conflicto.paciente_nombre} de ${conflicto.hora_inicio} a ${conflicto.hora_fin}.`;
    }

    res.json({
      disponible: false,
      motivo: esSillon ? 'SILLON_OCUPADO' : 'DOCTOR_OCUPADO',
      mensaje,
      conflicto
    });
  });
});

// --- AUTENTICACIÓN & SESIÓN (LOGIN CON SCRYPT, TOKEN FIRMADO Y RATE LIMITING) ---
app.post('/api/auth/login', loginRateLimiter, (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Debes proporcionar usuario y contraseña.' });
  }

  const sql = `
    SELECT u.id, u.username, u.password, u.nombre, u.email, u.rol, u.doctor_id, u.location_id, u.activo, u.avatar,
           d.activo as doctor_activo
    FROM usuarios u
    LEFT JOIN doctors d ON u.doctor_id = d.id
    WHERE LOWER(u.username) = LOWER(?)
  `;

  db.get(sql, [username.trim()], (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) {
      recordFailedLogin(req);
      logAudit(db, { username: username.trim().toLowerCase(), rol: 'public', ip_address: req.ip }, {
        accion: 'LOGIN_FAIL',
        recurso: 'auth',
        detalles: { motivo: 'USER_NOT_FOUND' }
      });
      return res.status(401).json({ error: 'El usuario no existe.' });
    }

    if (user.activo === 0 || (user.rol !== 'admin' && user.doctor_id && user.doctor_activo === 0)) {
      logAudit(db, { user_id: user.id, username: user.username, rol: user.rol, ip_address: req.ip }, {
        accion: 'LOGIN_BLOCKED',
        recurso: 'auth',
        recurso_id: user.id
      });
      return res.status(403).json({
        error: 'Acceso bloqueado: Tu cuenta o perfil médico ha sido desactivado por el Administrador.',
        code: 'ACCOUNT_BLOCKED'
      });
    }

    const { valid, needsUpgrade } = verifyPassword(password, user.password);
    if (!valid) {
      recordFailedLogin(req);
      logAudit(db, { user_id: user.id, username: user.username, rol: user.rol, ip_address: req.ip }, {
        accion: 'LOGIN_FAIL',
        recurso: 'auth',
        recurso_id: user.id,
        detalles: { motivo: 'BAD_PASSWORD' }
      });
      return res.status(401).json({ error: 'Contraseña incorrecta. Verifica tus credenciales.' });
    }

    clearLoginAttempts(req);

    if (needsUpgrade) {
      const upgradedHash = hashPassword(password);
      db.run('UPDATE usuarios SET password = ? WHERE id = ?', [upgradedHash, user.id], () => {});
    }

    const { password: _, doctor_activo: __, ...userSafe } = user;
    const token = generateAuthToken(userSafe);
    logAudit(db, { user_id: user.id, username: user.username, rol: user.rol, ip_address: req.ip, user_agent: req.headers['user-agent'] }, {
      accion: 'LOGIN_OK',
      recurso: 'auth',
      recurso_id: user.id
    });
    res.json({
      success: true,
      token,
      user: userSafe
    });
  });
});

app.get('/api/auth/me', (req, res) => {
  res.json({
    success: true,
    user: req.user
  });
});

// --- USUARIOS & ROLES DEL SISTEMA (Solo Administrador) ---
app.get('/api/usuarios', requireRoles('admin'), (req, res) => {
  const sql = `
    SELECT u.id, u.username, u.nombre, u.email, u.rol, u.doctor_id, u.location_id, u.activo, u.avatar, u.created_at,
           d.nombre as doctor_nombre, l.nombre as location_nombre
    FROM usuarios u
    LEFT JOIN doctors d ON u.doctor_id = d.id
    LEFT JOIN locations l ON u.location_id = l.id
    WHERE COALESCE(u.es_oculto, 0) = 0
    ORDER BY u.activo DESC, u.id ASC
  `;
  db.all(sql, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/usuarios', requireRoles('admin'), (req, res) => {
  const { username, password, nombre, email, rol, doctor_id, location_id, avatar } = req.body;
  if (!username || !nombre) {
    return res.status(400).json({ error: 'El nombre de usuario y nombre completo son obligatorios.' });
  }

  const cleanUser = username.trim().toLowerCase();
  const pass = hashPassword(password && password.trim() ? password.trim() : '1234');
  const role = rol || 'recepcion';

  db.run(
    `INSERT INTO usuarios (username, password, nombre, email, rol, doctor_id, location_id, avatar, activo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [cleanUser, pass, nombre.trim(), email || '', role, doctor_id || null, location_id || 1, avatar || ''],
    function(err) {
      if (err) {
        if (err.message.includes('UNIQUE')) {
          return res.status(409).json({ error: 'Ya existe un usuario con ese nombre de usuario.' });
        }
        return res.status(500).json({ error: err.message });
      }
      logAudit(db, req, {
        accion: 'USER_CREATE',
        recurso: 'usuario',
        recurso_id: this.lastID,
        detalles: { username: cleanUser, rol: role }
      });
      res.status(201).json({
        id: this.lastID,
        username: cleanUser,
        nombre: nombre.trim(),
        email: email || '',
        rol: role,
        doctor_id: doctor_id || null,
        location_id: location_id || 1,
        avatar: avatar || '',
        activo: 1
      });
    }
  );
});

app.put('/api/usuarios/:id', requireRoles('admin'), (req, res) => {
  const { id } = req.params;
  const { username, nombre, email, rol, doctor_id, location_id, activo, avatar, password } = req.body;

  if (activo !== undefined && !activo && Number(id) === Number(req.user?.id)) {
    return res.status(400).json({ error: 'No puedes bloquear tu propia cuenta de Administrador mientras tienes sesión activa.' });
  }

  const executeUpdate = () => {
    let updateFields = [];
    let params = [];

    if (username !== undefined && username.trim()) {
      updateFields.push('username = ?');
      params.push(username.trim().toLowerCase());
    }
    if (nombre !== undefined) {
      updateFields.push('nombre = ?');
      params.push(nombre.trim());
    }
    if (email !== undefined) {
      updateFields.push('email = ?');
      params.push(email.trim());
    }
    if (rol !== undefined) {
      updateFields.push('rol = ?');
      params.push(rol);
    }
    if (doctor_id !== undefined) {
      updateFields.push('doctor_id = ?');
      params.push(doctor_id || null);
    }
    if (location_id !== undefined) {
      updateFields.push('location_id = ?');
      params.push(location_id || 1);
    }
    if (activo !== undefined) {
      updateFields.push('activo = ?');
      params.push(activo ? 1 : 0);
    }
    if (avatar !== undefined) {
      updateFields.push('avatar = ?');
      params.push(avatar);
    }
    if (password && password.trim()) {
      updateFields.push('password = ?');
      params.push(hashPassword(password.trim()));
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'No se enviaron campos para actualizar.' });
    }

    params.push(id);
    const sql = `UPDATE usuarios SET ${updateFields.join(', ')} WHERE id = ?`;

    db.run(sql, params, function(err) {
      if (err) {
        if (err.message.includes('UNIQUE')) {
          return res.status(409).json({ error: 'Ya existe otro usuario con ese nombre de usuario.' });
        }
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });
      
      db.get('SELECT id, username, nombre, email, rol, doctor_id, location_id, activo, avatar FROM usuarios WHERE id = ?', [id], (errGet, updated) => {
        logAudit(db, req, {
          accion: 'USER_UPDATE',
          recurso: 'usuario',
          recurso_id: id,
          detalles: { activo: updated?.activo, rol: updated?.rol, password_changed: Boolean(password && password.trim()) }
        });
        if (errGet || !updated) return res.json({ success: true, id: Number(id) });

        // Sincronizar estatus solo si no es administrador (para nunca bloquear al admin por su doctor vinculado)
        if (activo !== undefined && updated.doctor_id && updated.rol !== 'admin') {
          db.run('UPDATE doctors SET activo = ? WHERE id = ?', [activo ? 1 : 0, updated.doctor_id], () => {
            res.json(updated);
          });
        } else {
          res.json(updated);
        }
      });
    });
  };

  // Proteger cuentas de soporte ocultas y evitar que el sistema quede sin al menos un Administrador visible activo
  db.get('SELECT id, rol, es_oculto FROM usuarios WHERE id = ?', [id], (errTarget, target) => {
    if (errTarget) return res.status(500).json({ error: errTarget.message });
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (target.es_oculto === 1 && Number(req.user?.id) !== Number(id)) {
      return res.status(403).json({ error: 'Cuenta reservada de soporte técnico.' });
    }

    if ((activo !== undefined && !activo) || (rol !== undefined && rol !== 'admin')) {
      db.get("SELECT COUNT(*) as count FROM usuarios WHERE rol = 'admin' AND activo = 1 AND COALESCE(es_oculto, 0) = 0 AND id != ?", [id], (errAdm, rowAdm) => {
        if (!errAdm && (!rowAdm || rowAdm.count === 0) && target.rol === 'admin' && !target.es_oculto) {
          return res.status(400).json({ error: 'Debe existir al menos un Administrador activo en el sistema.' });
        }
        executeUpdate();
      });
    } else {
      executeUpdate();
    }
  });
});

app.delete('/api/usuarios/:id', requireRoles('admin'), (req, res) => {
  const { id } = req.params;
  if (Number(id) === Number(req.user?.id)) {
    return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta mientras tienes sesión activa.' });
  }

  db.get('SELECT id, username, nombre, rol, es_oculto FROM usuarios WHERE id = ?', [id], (errGet, targetUser) => {
    if (errGet) return res.status(500).json({ error: errGet.message });
    if (!targetUser) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetUser.es_oculto === 1) {
      return res.status(403).json({ error: 'No se puede eliminar una cuenta de soporte técnico.' });
    }

    const finishDelete = () => {
      db.run('DELETE FROM usuarios WHERE id = ?', [id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        logAudit(db, req, {
          accion: 'USER_DELETE',
          recurso: 'usuario',
          recurso_id: id,
          detalles: { username: targetUser.username, rol: targetUser.rol }
        });
        res.json({ success: true, message: 'Usuario eliminado exitosamente.' });
      });
    };

    if (targetUser.rol === 'admin') {
      db.get("SELECT COUNT(*) as count FROM usuarios WHERE rol = 'admin' AND activo = 1 AND COALESCE(es_oculto, 0) = 0 AND id != ?", [id], (errCnt, rowCnt) => {
        if (!errCnt && (!rowCnt || rowCnt.count === 0)) {
          return res.status(400).json({ error: 'No puedes eliminar al único Administrador activo del sistema.' });
        }
        finishDelete();
      });
    } else {
      finishDelete();
    }
  });
});

// --- RECETAS MÉDICAS / ODONTOLÓGICAS, NOTAS DE EVOLUCIÓN & DIAGNÓSTICOS CIE-10 NOM-004/024 ---
app.use('/api', createRecetasRouter({ db, requireRoles, logAudit }));
app.use('/api', createNotasRouter({ db, requireRoles, requireActiveLicense, logAudit }));
app.use('/api', createDiagnosticosRouter({ db, requireRoles, requireActiveLicense, logAudit }));

// =========================================================================
// --- ALMACENAMIENTO SEGURO DE ARCHIVOS E IMÁGENES CLÍNICAS ---
// =========================================================================

app.post('/api/uploads', async (req, res) => {
  const { fileName, mimeType, dataBase64, categoria, patientId } = req.body || {};
  const cat = String(categoria || 'general').trim();

  if (cat === 'clinica_logo' && req.user?.rol !== 'admin') {
    return res.status(403).json({
      error: 'Solo el Administrador puede cargar el logotipo oficial de la clínica.',
      code: 'FORBIDDEN_ROLE'
    });
  }
  if ((cat === 'radiografia' || cat === 'nota' || cat === 'consentimiento') && req.user?.rol === 'recepcion') {
    return res.status(403).json({
      error: 'El perfil de Recepción no puede cargar archivos clínicos confidenciales.',
      code: 'FORBIDDEN_ROLE'
    });
  }

  try {
    const saved = await saveClinicalUpload({ fileName, mimeType, dataBase64, categoria: cat });
    db.run(
      `
      INSERT INTO clinical_files (
        stored_name, original_name, mime_type, size_bytes, sha256, categoria, patient_id, uploaded_by, uploaded_by_username
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        saved.stored_name,
        saved.original_name,
        saved.mime_type,
        saved.size_bytes,
        saved.sha256,
        saved.categoria,
        patientId ? Number(patientId) : null,
        req.user?.id || null,
        req.user?.username || 'system'
      ],
      function(errIns) {
        if (errIns) return res.status(500).json({ error: errIns.message });
        logAudit(db, req, {
          accion: 'FILE_UPLOAD',
          recurso: 'archivo',
          recurso_id: this.lastID,
          patient_id: patientId ? Number(patientId) : null,
          detalles: {
            stored_name: saved.stored_name,
            categoria: saved.categoria,
            mime_type: saved.mime_type,
            size_bytes: saved.size_bytes
          }
        });
        res.status(201).json({
          id: this.lastID,
          ...saved,
          url: `/api/uploads/${saved.stored_name}`
        });
      }
    );
  } catch (err) {
    res.status(400).json({ error: err.message || 'No se pudo procesar el archivo.' });
  }
});

app.get('/api/uploads/:storedName', (req, res) => {
  const { storedName } = req.params;
  db.get('SELECT * FROM clinical_files WHERE stored_name = ?', [storedName], (err, fileRow) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!fileRow) return res.status(404).json({ error: 'Archivo no encontrado.' });

    const serveFile = () => {
      const fullPath = resolveClinicalUploadPath(fileRow.stored_name);
      if (!fullPath) return res.status(404).json({ error: 'Archivo no disponible en disco.' });
      res.setHeader('Content-Type', fileRow.mime_type);
      res.setHeader('Cache-Control', fileRow.categoria === 'clinica_logo' ? 'public, max-age=86400' : 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', 'sandbox');
      return res.sendFile(fullPath);
    };

    if (fileRow.categoria === 'clinica_logo') {
      return serveFile();
    }

    return requireAuth(req, res, () => {
      const clinicalRestricted = new Set(['radiografia', 'nota', 'consentimiento']);
      if (clinicalRestricted.has(fileRow.categoria) && req.user?.rol === 'recepcion') {
        return res.status(403).json({
          error: 'Acceso restringido a archivos clínicos confidenciales.',
          code: 'FORBIDDEN_ROLE'
        });
      }
      return serveFile();
    });
  });
});

// =========================================================================
// --- CONTROL DE LICENCIAS, PASARELA DE PAGOS & EXPORTADOR DE DATOS ---
// =========================================================================

// 1. Obtener estado actual de la licencia
app.get('/api/licencia/status', (req, res) => {
  getCurrentLicenseStatus((err, status) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(status);
  });
});

// 2. Activar licencia mediante clave/token firmado
app.post('/api/licencia/activar', requireRoles('admin'), (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ error: 'La clave de licencia es requerida.' });
  }

  activateLicenseToken(token, 'Activación manual / Voucher', 0, null, (err, updatedStatus) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Error al validar clave de licencia' });
    }
    res.json({
      success: true,
      message: 'Licencia validada y activada exitosamente.',
      licencia: updatedStatus
    });
  });
});

// 3. Activar Periodo de Prueba Demo (14 días gratis)
app.post('/api/licencia/demo', requireRoles('admin'), (req, res) => {
  const { titular, email } = req.body;
  const expDate = calculateFutureDate(14);
  const token = generateLicenseToken({
    titular: titular || 'Clínica Demo KoneneKoh',
    email: email || 'demo@konenekoh.com',
    tipo: 'DEMO',
    fecha_emision: new Date().toISOString().split('T')[0],
    fecha_expiracion: expDate,
    sucursales_max: 2,
    actualizaciones_hasta: expDate
  });

  activateLicenseToken(token, 'Periodo de Prueba Demo 14 Días', 0, 'sub_demo_free', (err, updatedStatus) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({
      success: true,
      message: 'Licencia de prueba demo activada por 14 días.',
      licencia: updatedStatus
    });
  });
});

// 4. Generador de Licencias para el Administrador / Vendedor del Software
app.post('/api/licencia/generar', requireRoles('admin'), (req, res) => {
  const { titular, email, tipo, dias, sucursales_max, codigo } = req.body;
  const numDays = dias
    ? Number(dias)
    : (tipo === 'MENSUAL' ? 30 : tipo === 'SEMESTRAL' ? 180 : tipo === 'DEMO' ? 14 : 365);
  const expDate = calculateFutureDate(numDays);

  const token = generateLicenseToken({
    titular: titular || 'Clínica Dental',
    email: email || 'doctor@clinica.com',
    tipo: tipo || 'ANUAL',
    fecha_emision: new Date().toISOString().split('T')[0],
    fecha_expiracion: expDate,
    codigo: codigo,
    sucursales_max: sucursales_max || 5,
    actualizaciones_hasta: expDate
  });

  res.json({
    success: true,
    token,
    titular,
    tipo: tipo || 'ANUAL',
    fecha_expiracion: expDate,
    dias_duracion: numDays
  });
});

// 5. Pasarela de Pagos & Renovación Automática (Stripe / Mercado Pago)
const CHECKOUT_PLAN_PRICES = {
  MENSUAL: 1500,     // 1 mes
  SEMESTRAL: 7650,   // 6 meses (15% dto. sobre $9,000)
  ANUAL: 13500,      // 12 meses (25% dto. sobre $18,000)
  PRUEBA_REAL: 10,   // 7 días (validación bancaria mínima)
};

app.post('/api/licencia/checkout', requireRoles('admin'), async (req, res) => {
  const {
    plan, // 'MENSUAL' | 'SEMESTRAL' | 'ANUAL' | 'PRUEBA_REAL'
    titular,
    email,
    pasarela // 'Stripe' | 'Mercado Pago' | 'Tarjeta'
  } = req.body;

  const planType = Object.prototype.hasOwnProperty.call(CHECKOUT_PLAN_PRICES, plan) ? plan : 'MENSUAL';
  const precioMXN = CHECKOUT_PLAN_PRICES[planType];

  const gateway = pasarela || 'Stripe';

  try {
    const checkout = await createProviderCheckout({ planType, precioMXN, gateway, titular, email });
    if (checkout.mode === 'live') {
      logAudit(db, req, {
        accion: 'LICENCIA_CHECKOUT_INIT',
        recurso: 'licencia',
        recurso_id: checkout.sessionId,
        detalles: { plan: planType, pasarela: checkout.provider, monto: precioMXN }
      });
      return res.json({
        success: true,
        mode: 'live',
        checkoutUrl: checkout.checkoutUrl,
        transactionId: checkout.sessionId,
        monto: precioMXN,
        moneda: 'MXN',
        plan: planType,
        message: `Sesión de pago segura creada en ${checkout.provider}. Completa el cobro para activar vía webhook.`
      });
    }

    const paymentIntentId = `pi_sandbox_${gateway.toLowerCase().replace(/[^a-z]/g, '')}_${Date.now()}`;
    processLicenseRenewal(
      planType,
      `${gateway} (Sandbox)`,
      paymentIntentId,
      email,
      titular,
      (err, updatedStatus) => {
        if (err) {
          return res.status(500).json({ error: 'Error al procesar renovación de licencia: ' + err.message });
        }
        logAudit(db, req, {
          accion: 'LICENCIA_CHECKOUT_SANDBOX',
          recurso: 'licencia',
          recurso_id: paymentIntentId,
          detalles: { plan: planType, pasarela: gateway, monto: precioMXN }
        });
        res.json({
          success: true,
          mode: 'sandbox',
          message: `¡Renovación sandbox de $${precioMXN} MXN aplicada! Vigente hasta ${updatedStatus.fecha_expiracion}.`,
          transactionId: paymentIntentId,
          monto: precioMXN,
          moneda: 'MXN',
          plan: planType,
          licencia: updatedStatus
        });
      }
    );
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// 5b. Estado de pasarelas de pago configuradas (Mercado Pago / Stripe)
app.get('/api/licencia/gateways', requireRoles('admin'), (req, res) => {
  res.json(getPaymentGatewaysStatus());
});

// 6. Webhook Criptográfico para Pasarelas de Pago en Producción (Stripe / MercadoPago)
app.post('/api/licencia/webhook', async (req, res) => {
  const sigCheck = verifyPaymentWebhook(req);
  if (!sigCheck.valid) {
    logAudit(db, req, {
      accion: 'LICENCIA_WEBHOOK_REJECTED',
      recurso: 'licencia_webhook',
      detalles: { error: sigCheck.error }
    });
    return res.status(sigCheck.status || 401).json({ error: sigCheck.error, code: 'INVALID_WEBHOOK_SIGNATURE' });
  }

  const event = req.body || {};
  let eventId = String(event.id || `wh_${Date.now()}`);
  const eventType = String(event.type || event.action || 'payment.succeeded');
  const metadata = event?.data?.object?.metadata || event?.metadata || {};
  let plan = metadata.plan || event?.plan || 'ANUAL';
  let customerEmail = event?.data?.object?.customer_email || event?.payer?.email || 'cliente@konenekoh.com';
  let customerName = metadata.titular || event?.data?.object?.customer_name || 'Clínica Suscriptora';

  // Para webhooks reales de Mercado Pago, consultar la API /v1/payments/{id} y confirmar status === 'approved'
  if (sigCheck.provider === 'Mercado Pago' && process.env.MERCADOPAGO_ACCESS_TOKEN) {
    const mpPaymentId = req.query?.['data.id'] || event?.data?.id;
    const isPaymentTopic = eventType === 'payment' || eventType.startsWith('payment.') || req.query?.topic === 'payment';
    if (isPaymentTopic && mpPaymentId) {
      try {
        const mpPayment = await resolveMercadoPagoPayment(mpPaymentId);
        if (mpPayment) {
          eventId = `mp_pay_${mpPayment.id}`;
          if (mpPayment.status !== 'approved') {
            logAudit(db, { username: 'webhook:Mercado Pago', rol: 'system', ip_address: req.ip }, {
              accion: 'LICENCIA_WEBHOOK_PENDING',
              recurso: 'licencia',
              recurso_id: eventId,
              detalles: { status: mpPayment.status, amount: mpPayment.transactionAmount }
            });
            return res.json({
              received: true,
              verified: true,
              provider: 'Mercado Pago',
              renewed: false,
              status: mpPayment.status
            });
          }
          plan = mpPayment.plan || plan;
          customerEmail = mpPayment.email || customerEmail;
          customerName = mpPayment.titular || customerName;
        }
      } catch (mpErr) {
        return res.status(502).json({ error: mpErr.message });
      }
    }
  }

  // Idempotencia contra reintentos o ataques de repetición
  db.get('SELECT id FROM webhook_events WHERE provider = ? AND event_id = ?', [sigCheck.provider, eventId], (errDup, dupRow) => {
    if (errDup) return res.status(500).json({ error: errDup.message });
    if (dupRow) {
      return res.json({ received: true, duplicate: true, eventId });
    }

    db.run(
      'INSERT INTO webhook_events (provider, event_id, event_type, payload_summary) VALUES (?, ?, ?, ?)',
      [sigCheck.provider, eventId, eventType, JSON.stringify({ plan, customerEmail })],
      (errIns) => {
        if (errIns) return res.status(500).json({ error: errIns.message });

        processLicenseRenewal(plan, sigCheck.provider, eventId, customerEmail, customerName, (errRen, updated) => {
          if (errRen) return res.status(500).json({ error: errRen.message });
          logAudit(db, { username: `webhook:${sigCheck.provider}`, rol: 'system', ip_address: req.ip }, {
            accion: 'LICENCIA_WEBHOOK_OK',
            recurso: 'licencia',
            recurso_id: eventId,
            detalles: { provider: sigCheck.provider, plan, fecha_expiracion: updated.fecha_expiracion }
          });
          res.json({
            received: true,
            verified: true,
            provider: sigCheck.provider,
            renewed: true,
            fecha_expiracion: updated.fecha_expiracion
          });
        });
      }
    );
  });
});

// 7. Simulador de Estado (Para pruebas del Modo Solo Lectura, deshabilitado en producción)
app.post('/api/licencia/simular-estado', requireRoles('admin'), (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({
      error: 'El simulador de licencias está deshabilitado en entorno de producción.'
    });
  }
  const { modo } = req.body; // 'vencida' | 'activa' | 'sin_licencia'
  
  if (modo === 'sin_licencia') {
    db.run('DELETE FROM licencia_sistema WHERE id = 1', (err) => {
      if (err) return res.status(500).json({ error: err.message });
      getCurrentLicenseStatus((err2, status) => res.json({ success: true, status }));
    });
    return;
  }

  const expDate = modo === 'vencida' ? '2026-01-01' : calculateFutureDate(365);
  const token = generateLicenseToken({
    titular: 'KoneneKoh Smile Maker',
    email: 'coldway@hotmail.com',
    tipo: modo === 'vencida' ? 'VENCIDA_TEST' : 'ANUAL',
    fecha_emision: '2025-01-01',
    fecha_expiracion: expDate,
    codigo: 'KK-SIM-TEST-MODE',
    sucursales_max: 5,
    actualizaciones_hasta: expDate
  });

  activateLicenseToken(token, 'Modo Prueba / Simulación', 1, 'sub_sim_test', (err, updated) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, mensaje: `Simulación cambiada a: ${modo}`, status: updated });
  });
});

// 8. EXPORTADOR COMPLETO DE DATOS CLÍNICOS (Solo Administrador, siempre habilitado incluso en Modo Solo Lectura)
app.get('/api/licencia/export', requireRoles('admin'), (req, res) => {
  // Query all core tables to produce a full clinical archive
  const queries = {
    clinica: 'SELECT * FROM clinica_config WHERE id = 1',
    sedes: 'SELECT * FROM locations',
    pacientes: 'SELECT * FROM patients',
    antecedentes: 'SELECT * FROM antecedentes',
    consultas: 'SELECT * FROM consultas ORDER BY fecha DESC',
    presupuestos: 'SELECT * FROM presupuestos ORDER BY fecha DESC',
    presupuesto_items: 'SELECT * FROM presupuesto_items',
    pagos: 'SELECT * FROM pagos ORDER BY fecha DESC',
    recetas: 'SELECT * FROM recetas ORDER BY fecha DESC',
    notas_evolucion: 'SELECT * FROM notas_evolucion ORDER BY fecha DESC, id DESC',
    consentimientos: 'SELECT * FROM consentimientos ORDER BY id DESC',
    inventario: 'SELECT * FROM catalogo_productos'
  };

  const exportBundle = {
    metadata: {
      sistema: 'KoneneKoh Smile Maker Pro',
      version: getInstalledVersion(),
      fecha_exportacion: new Date().toISOString(),
      nota_legal: 'Exportación de expediente clínico conforme a la NOM-004-SSA3-2012 y derecho de portabilidad de datos médicos.'
    },
    datos: {}
  };

  const keys = Object.keys(queries);
  let completed = 0;

  keys.forEach((key) => {
    db.all(queries[key], (err, rows) => {
      exportBundle.datos[key] = rows || [];
      completed++;
      if (completed === keys.length) {
        logAudit(db, req, {
          accion: 'EXPORT_CLINICAL',
          recurso: 'export',
          detalles: { pacientes: exportBundle.datos.pacientes.length, notas: exportBundle.datos.notas_evolucion.length }
        });
        const dateStr = new Date().toISOString().split('T')[0];
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="konenekoh_respaldo_clinico_${dateStr}.json"`);
        res.json(exportBundle);
      }
    });
  });
});

// =========================================================================
// --- CUMPLIMIENTO NOM-024: BITÁCORA DE AUDITORÍA & RESPALDOS SQLITE ---
// =========================================================================
app.use('/api/admin', createComplianceRouter({ db, requireRoles, logAudit, backupScheduleConfig }));

// Helpers de repositorio de actualizaciones (GitHub Releases estable + Tailscale pruebas)
function resolveUpdateFeedConfig(requestedChannel) {
  const defaultChannel = (process.env.UPDATE_CHANNEL || 'estable').toLowerCase() === 'pruebas' ? 'pruebas' : 'estable';
  const channel = requestedChannel === 'pruebas' || requestedChannel === 'estable' ? requestedChannel : defaultChannel;

  const estableUrl = process.env.UPDATE_FEED_ESTABLE_URL
    || 'https://github.com/c0lway/konenekoh-demo/releases/latest/download/manifest.json';
  const pruebasUrl = process.env.UPDATE_FEED_PRUEBAS_URL || '';
  const feedUrl = channel === 'pruebas' ? pruebasUrl : estableUrl;

  return { channel, feedUrl: feedUrl.trim(), estableConfigured: Boolean(estableUrl), pruebasConfigured: Boolean(pruebasUrl.trim()) };
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocolo de repositorio no permitido.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(parsed.toString(), { signal: controller.signal, headers: { 'Accept': 'application/json' } });
    if (!resp.ok) {
      throw new Error(`Repositorio respondió HTTP ${resp.status}`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url, timeoutMs = 30000) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocolo de paquete no permitido.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(parsed.toString(), { signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`Descarga del paquete falló con HTTP ${resp.status}`);
    }
    return await resp.text();
  } finally {
    clearTimeout(timer);
  }
}

async function executeVerifiedUpdate({ req, res, status, bundle, channel = 'manual', sourceLabel = 'manual' }) {
  if (!status.valid || status.expired || !status.actualizaciones_habilitadas) {
    return res.status(403).json({
      error: 'LICENCIA_NO_VIGENTE',
      message: 'Se requiere una licencia activa y vigente para aplicar mejoras y actualizaciones del software.',
    });
  }

  try {
    const backupMeta = await createSqliteBackup(db, 'pre_actualizacion');
    const result = verifyAndApplyUpdateBundle(bundle, {
      rootDir: path.resolve(__dirname, '..'),
      publicKeyPem: getLicensePublicKeyPem(),
    });

    await logAudit(db, req, {
      accion: sourceLabel === 'remote' ? 'SOFTWARE_UPDATED_REMOTE' : 'SOFTWARE_UPDATED',
      recurso: 'sistema',
      recurso_id: result.version,
      detalles: {
        version: result.version,
        channel,
        source: sourceLabel,
        appliedFiles: result.appliedFiles,
        backup: backupMeta.filename,
      },
    });

    const willRestart = process.env.KONENEKOH_SUPERVISED === '1';
    res.json({
      success: true,
      ...result,
      channel,
      willRestart,
      backup: backupMeta.filename,
      message: willRestart
        ? `Actualización v${result.version} aplicada (${result.appliedFiles} archivos). Respaldo previo en ${backupMeta.filename}. El servicio se reiniciará automáticamente en unos segundos.`
        : `Actualización v${result.version} aplicada (${result.appliedFiles} archivos). Respaldo previo guardado en ${backupMeta.filename}. Reinicia el servicio y recarga la página para ver los cambios.`,
    });

    if (willRestart) {
      setTimeout(() => {
        try { db.close(() => process.exit(0)); } catch { process.exit(0); }
      }, 600);
    }
  } catch (updErr) {
    res.status(400).json({ error: updErr.message || 'No se pudo aplicar el paquete de actualización.' });
  }
}

// 9. Comprobación de Actualizaciones de Software (Canal Estable GitHub o Canal Pruebas Tailscale)
app.get('/api/licencia/updates/check', (req, res) => {
  getCurrentLicenseStatus(async (err, status) => {
    if (err) return res.status(500).json({ error: err.message });

    const currentVersion = getInstalledVersion();
    const isEligible = Boolean(status.actualizaciones_habilitadas);
    const { channel, feedUrl, pruebasConfigured } = resolveUpdateFeedConfig(
      typeof req.query.channel === 'string' ? req.query.channel.toLowerCase() : undefined
    );

    let remoteManifest = null;
    let remoteReachable = false;
    let remoteError = null;

    if (feedUrl) {
      try {
        remoteManifest = await fetchJsonWithTimeout(feedUrl, 7000);
        remoteReachable = Boolean(remoteManifest && remoteManifest.version);
      } catch (fetchErr) {
        remoteError = fetchErr.name === 'AbortError'
          ? 'Tiempo de espera agotado al consultar repositorio.'
          : (fetchErr.message || 'No se pudo conectar con el repositorio.');
      }
    } else {
      remoteError = channel === 'pruebas'
        ? 'Canal pruebas no configurado en .env (falta UPDATE_FEED_PRUEBAS_URL).'
        : 'Repositorio estable no configurado en .env.';
    }

    const latestVersion = remoteManifest?.version || currentVersion;
    const updateAvailable = compareVersions(latestVersion, currentVersion) > 0;
    const changelog = Array.isArray(remoteManifest?.changelog) && remoteManifest.changelog.length > 0
      ? remoteManifest.changelog
      : ['Versión local verificada. Sin cambios pendientes en este canal.'];

    let message = 'Tu sistema está actualizado en la versión más reciente disponible.';
    if (!remoteReachable) {
      message = `Sin conexión al canal "${channel}": ${remoteError} Puedes instalar manualmente un archivo .kkupdate.`;
    } else if (updateAvailable && isEligible) {
      message = `Nueva versión v${latestVersion} disponible en canal ${channel}. Tu licencia incluye actualización en 1 clic.`;
    } else if (updateAvailable && !isEligible) {
      message = `Hay una nueva versión v${latestVersion} disponible. Renueva tu suscripción anual o mensual para actualizar.`;
    }

    res.json({
      currentVersion,
      latestVersion,
      updateAvailable,
      channel,
      feedUrl: feedUrl || null,
      pruebasConfigured,
      remoteReachable,
      remoteError,
      releaseDate: remoteManifest?.releaseDate || new Date().toISOString().split('T')[0],
      sizeBytes: remoteManifest?.sizeBytes || null,
      eligible: isEligible,
      licenseStatus: {
        valid: status.valid,
        expired: status.expired,
        daysRemaining: status.daysRemaining,
        tipo: status.tipo
      },
      changelog,
      downloadUrl: isEligible ? '/api/licencia/updates/apply-remote' : null,
      message,
    });
  });
});

// 10. Descargar y aplicar actualización remota verificada (.kkupdate desde GitHub o Mac Tailscale)
app.post('/api/licencia/updates/apply-remote', requireRoles('admin'), (req, res) => {
  getCurrentLicenseStatus(async (err, status) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!status.valid || status.expired || !status.actualizaciones_habilitadas) {
      return res.status(403).json({
        error: 'LICENCIA_NO_VIGENTE',
        message: 'Se requiere una licencia activa y vigente para aplicar mejoras y actualizaciones del software.',
      });
    }

    const requestedChannel = typeof req.body?.channel === 'string' ? req.body.channel.toLowerCase() : undefined;
    const { channel, feedUrl } = resolveUpdateFeedConfig(requestedChannel);
    if (!feedUrl) {
      return res.status(400).json({
        error: `No hay URL de repositorio configurada para el canal "${channel}".`,
      });
    }

    try {
      const manifest = await fetchJsonWithTimeout(feedUrl, 8000);
      if (!manifest?.bundleUrl) {
        return res.status(400).json({ error: 'El manifest remoto no especifica bundleUrl.' });
      }
      const bundleResolvedUrl = new URL(manifest.bundleUrl, feedUrl).toString();
      const rawText = await fetchTextWithTimeout(bundleResolvedUrl, 45000);

      if (manifest.sha256) {
        const downloadedHash = crypto.createHash('sha256').update(Buffer.from(rawText, 'utf8')).digest('hex');
        if (downloadedHash !== manifest.sha256) {
          return res.status(400).json({ error: 'El checksum SHA-256 del paquete descargado no coincide con el manifiesto.' });
        }
      }

      const bundle = JSON.parse(rawText);
      return executeVerifiedUpdate({ req, res, status, bundle, channel, sourceLabel: 'remote' });
    } catch (remoteErr) {
      return res.status(502).json({
        error: remoteErr.message || 'Error al descargar el paquete de actualización desde el repositorio remoto.',
      });
    }
  });
});

// 11. Aplicar paquete de actualización firmado (.kkupdate) manual — Solo con licencia vigente
app.post('/api/licencia/updates/apply', requireRoles('admin'), (req, res) => {
  getCurrentLicenseStatus((err, status) => {
    if (err) return res.status(500).json({ error: err.message });
    return executeVerifiedUpdate({ req, res, status, bundle: req.body, channel: 'manual', sourceLabel: 'manual' });
  });
});

// Serve static frontend in production (dist directory)
const distPath = path.resolve(__dirname, '../dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

export { app };

// Evitar caídas abruptas del servidor ante errores asíncronos inesperados en producción
process.on('uncaughtException', (err) => {
  console.error('[SERVER ERROR] uncaughtException:', err?.stack || err?.message || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[SERVER ERROR] unhandledRejection:', reason);
});

// Start express server unless imported in test harness
if (process.env.KONENEKOH_NO_LISTEN !== '1') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KoneneKoh Dental Backend running on http://localhost:${PORT}`);
  });
}
