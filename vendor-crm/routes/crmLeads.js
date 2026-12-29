import express from 'express';

const INTERACTION_TYPES = ['Llamada', 'WhatsApp', 'Demo', 'Visita', 'Nota'];

const CSV_EXPORT_COLUMNS = [
  'id',
  'clinica_nombre',
  'doctor_nombre',
  'telefono',
  'email',
  'zona',
  'direccion',
  'estatus',
  'sistema_actual',
  'prioridad',
  'proxima_accion',
  'notas_generales',
  'pagina_web',
  'creado_en',
];

const HEADER_ALIASES = {
  clinica_nombre: ['clinica_nombre', 'clinica', 'nombre_clinica', 'nombre_de_clinica', 'clinic', 'empresa', 'nombre'],
  doctor_nombre: ['doctor_nombre', 'doctor', 'nombre_doctor', 'medico', 'contacto', 'responsable'],
  telefono: ['telefono', 'tel', 'celular', 'whatsapp', 'phone', 'movil'],
  email: ['email', 'correo', 'correo_electronico', 'mail'],
  zona: ['zona', 'ciudad', 'municipio', 'alcaldia', 'colonia', 'region'],
  direccion: ['direccion', 'domicilio', 'address', 'ubicacion'],
  estatus: ['estatus', 'estado', 'status', 'etapa'],
  sistema_actual: ['sistema_actual', 'sistema', 'software_actual', 'software'],
  prioridad: ['prioridad', 'priority'],
  proxima_accion: ['proxima_accion', 'seguimiento', 'next_action'],
  notas_generales: ['notas_generales', 'notas', 'observaciones', 'comentarios', 'notes'],
  pagina_web: ['pagina_web', 'sitio_web', 'web', 'website', 'url'],
};

function createDbHelpers(db) {
  const all = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
    });

  const get = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });

  const run = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.run(sql, params, function onRun(err) {
        if (err) return reject(err);
        resolve({ lastID: this.lastID, changes: this.changes });
      });
    });

  return { all, get, run };
}

function cleanText(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizePhoneDigits(phone) {
  return String(phone || '').replace(/\D+/g, '');
}

function normalizePhone(phone) {
  return sanitizePhoneDigits(phone);
}

function cleanPhone10(phone) {
  const digits = sanitizePhoneDigits(phone);
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function normalizeHeader(header) {
  return String(header || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');
}

function resolveColumnKey(rawHeader) {
  const normalized = normalizeHeader(rawHeader);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(normalized)) return field;
  }
  return null;
}

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim().length > 0) || '';
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') commas += 1;
    else if (!inQuotes && ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

function parseCsvRows(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => String(v).trim().length > 0));
}

function escapeCsvCell(value) {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Crea el router modular del CRM de Ventas B2B (Prospección y Conversión a Cliente).
 * Opera exclusivamente sobre keys/vendor-crm.db (aislado de la base clínica).
 */
export function createCrmRouter(db) {
  const router = express.Router();
  const { all, get, run } = createDbHelpers(db);

  // Convertir un prospecto en cliente oficial de licencias (vinculando cliente_id)
  router.post('/leads/:id/convertir', async (req, res) => {
    try {
      const lead = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!lead) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }

      if (lead.cliente_id) {
        const existingClient = await get('SELECT * FROM clientes WHERE id = ?', [lead.cliente_id]);
        if (existingClient) {
          return res.json({ cliente: existingClient, lead, reused: true });
        }
      }

      const ins = await run(
        `INSERT INTO clientes (
          nombre_clinica, doctor_titular, email, telefono, ciudad, rfc, notas
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          lead.clinica_nombre,
          lead.doctor_nombre || 'Titular',
          lead.email || '',
          lead.telefono || '',
          lead.zona || '',
          '',
          lead.notas_generales || '',
        ]
      );

      await run("UPDATE crm_leads SET cliente_id = ?, estatus = 'Cerrado' WHERE id = ?", [
        ins.lastID,
        lead.id,
      ]);

      await run(
        'INSERT INTO crm_interacciones (lead_id, tipo, resultado) VALUES (?, ?, ?)',
        [lead.id, 'Nota', 'Prospecto convertido a Cliente Oficial para emisión de licencia Ed25519.']
      );

      const cliente = await get('SELECT * FROM clientes WHERE id = ?', [ins.lastID]);
      const updatedLead = await get('SELECT * FROM crm_leads WHERE id = ?', [lead.id]);
      res.status(201).json({ cliente, lead: updatedLead, reused: false });
    } catch (err) {
      console.error('Error convirtiendo lead a cliente:', err);
      res.status(500).json({ error: 'No se pudo convertir el prospecto a cliente.' });
    }
  });

  // KPIs de prospección y MRR proyectado ($1,500 MXN/mes por cierre)
  router.get('/kpis', async (req, res) => {
    try {
      const row = await get(`
        SELECT
          COUNT(*) as total_leads,
          SUM(CASE WHEN estatus = 'Nuevo' THEN 1 ELSE 0 END) as nuevos_por_llamar,
          SUM(CASE WHEN estatus = 'Demo Agendada' THEN 1 ELSE 0 END) as demos_agendadas,
          SUM(CASE WHEN estatus = 'Cotización' THEN 1 ELSE 0 END) as cotizaciones_enviadas,
          SUM(CASE WHEN estatus = 'Cerrado' THEN 1 ELSE 0 END) as cerrados,
          SUM(CASE WHEN proxima_accion IS NOT NULL AND date(proxima_accion) <= date('now', 'localtime') AND estatus NOT IN ('Cerrado', 'Descartado') THEN 1 ELSE 0 END) as pendientes_hoy
        FROM crm_leads
      `);
      const cerrados = Number(row?.cerrados || 0);
      res.json({
        total_leads: Number(row?.total_leads || 0),
        nuevos_por_llamar: Number(row?.nuevos_por_llamar || 0),
        demos_agendadas: Number(row?.demos_agendadas || 0),
        cotizaciones_enviadas: Number(row?.cotizaciones_enviadas || 0),
        cerrados,
        mrr_proyectado: cerrados * 1500,
        pendientes_hoy: Number(row?.pendientes_hoy || 0),
      });
    } catch (err) {
      console.error('Error calculando KPIs CRM:', err);
      res.status(500).json({ error: 'Error al calcular métricas del CRM.' });
    }
  });

  // Listar leads con filtros opcionales
  router.get('/leads', async (req, res) => {
    try {
      const { estatus, prioridad, zona, q, pendientes_hoy } = req.query;
      const conditions = [];
      const params = [];

      if (estatus && estatus !== 'Todos') {
        conditions.push('l.estatus = ?');
        params.push(String(estatus).trim());
      }
      if (prioridad) {
        conditions.push('l.prioridad = ?');
        params.push(String(prioridad).trim());
      }
      if (zona) {
        conditions.push('l.zona = ?');
        params.push(String(zona).trim());
      }
      if (pendientes_hoy === '1' || pendientes_hoy === 'true') {
        conditions.push("l.proxima_accion IS NOT NULL AND date(l.proxima_accion) <= date('now', 'localtime') AND l.estatus NOT IN ('Cerrado', 'Descartado')");
      }
      if (q) {
        const like = `%${String(q).trim()}%`;
        conditions.push('(l.clinica_nombre LIKE ? OR l.doctor_nombre LIKE ? OR l.telefono LIKE ? OR l.email LIKE ?)');
        params.push(like, like, like, like);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const leads = await all(
        `SELECT l.*,
          (SELECT COUNT(*) FROM crm_interacciones i WHERE i.lead_id = l.id) as total_interacciones,
          (SELECT i.resultado FROM crm_interacciones i WHERE i.lead_id = l.id ORDER BY datetime(i.fecha) DESC, i.id DESC LIMIT 1) as ultima_interaccion
         FROM crm_leads l ${whereClause}
         ORDER BY datetime(l.creado_en) DESC, l.id DESC`,
        params
      );
      res.json(leads);
    } catch (err) {
      console.error('Error listando leads CRM:', err);
      res.status(500).json({ error: 'Error al consultar leads del CRM.' });
    }
  });

  // Plantilla CSV de ejemplo para importación
  router.get('/leads/template', (req, res) => {
    const headers = [
      'clinica_nombre',
      'doctor_nombre',
      'telefono',
      'email',
      'zona',
      'direccion',
      'estatus',
      'sistema_actual',
      'prioridad',
      'proxima_accion',
      'notas_generales',
    ];
    const sampleRows = [
      [
        'Dental Sonrisa Feliz',
        'Dra. Laura Méndez',
        '55 1234 5678',
        'contacto@sonrisafeliz.mx',
        'Querétaro Centro',
        'Av. Constituyentes 120',
        'Nuevo',
        'Excel / Papel',
        'Alta',
        new Date().toISOString().slice(0, 10),
        'Interesada en odontograma y recetas',
      ],
      [
        'Ortodoncia Integral Bajío',
        'Dr. Carlos Pérez',
        '(442) 987-6543',
        'dr.perez@ortobajio.com',
        'Juriquilla',
        'Blvd. Universitario 45',
        'Nuevo',
        'Dentalink',
        'Media',
        '',
        'Llamar después de las 4pm',
      ],
    ];
    const lines = [
      headers.join(','),
      ...sampleRows.map((r) => r.map((v) => escapeCsvCell(v)).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="crm_leads_plantilla.csv"');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  });

  // Exportar leads a CSV
  router.get('/leads/export', async (req, res) => {
    try {
      const leads = await all('SELECT * FROM crm_leads ORDER BY id ASC');
      const headerLine = CSV_EXPORT_COLUMNS.join(',');
      const dataLines = leads.map((lead) =>
        CSV_EXPORT_COLUMNS.map((col) => escapeCsvCell(lead[col])).join(',')
      );
      const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="crm_leads.csv"');
      res.send(csvContent);
    } catch (err) {
      console.error('Error exportando leads CRM:', err);
      res.status(500).json({ error: 'Error al exportar leads a CSV.' });
    }
  });

  // Importación masiva desde CSV (omitir teléfonos duplicados)
  router.post(
    '/leads/import',
    express.text({ type: ['text/csv', 'text/plain', 'application/csv'], limit: '5mb' }),
    async (req, res) => {
      try {
        const csvPayload =
          typeof req.body === 'string'
            ? req.body
            : req.body?.csv || req.body?.csvText || '';

        const rows = parseCsvRows(csvPayload);
        if (rows.length < 2) {
          return res.status(400).json({
            error: 'El archivo CSV debe incluir fila de encabezados y al menos un registro.',
          });
        }

        const columnMap = rows[0].map((header) => resolveColumnKey(header));
        if (!columnMap.includes('clinica_nombre') || !columnMap.includes('telefono')) {
          return res.status(400).json({
            error: 'El CSV debe contener al menos las columnas "clinica_nombre" y "telefono".',
          });
        }

        const existingRows = await all('SELECT telefono FROM crm_leads');
        const seenPhones = new Set(existingRows.map((r) => normalizePhone(r.telefono)));

        let insertados = 0;
        let omitidosDuplicados = 0;
        const errores = [];

        for (let i = 1; i < rows.length; i += 1) {
          const rawRow = rows[i];
          const record = {};
          columnMap.forEach((field, idx) => {
            if (field) record[field] = cleanText(rawRow[idx]);
          });

          if (!record.clinica_nombre || !record.telefono) {
            errores.push({ fila: i + 1, motivo: 'Falta clinica_nombre o telefono.' });
            continue;
          }

          const cleanPhone = sanitizePhoneDigits(record.telefono);
          if (cleanPhone.length < 7) {
            errores.push({ fila: i + 1, motivo: `Teléfono inválido (${record.telefono}): requiere al menos 7 dígitos numéricos.` });
            continue;
          }

          if (seenPhones.has(cleanPhone)) {
            omitidosDuplicados += 1;
            continue;
          }

          await run(
            `INSERT INTO crm_leads (
              clinica_nombre, doctor_nombre, telefono, email, zona, direccion,
              estatus, sistema_actual, prioridad, proxima_accion, notas_generales, pagina_web
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              record.clinica_nombre,
              record.doctor_nombre || null,
              cleanPhone,
              record.email || null,
              record.zona || null,
              record.direccion || null,
              record.estatus || 'Nuevo',
              record.sistema_actual || null,
              record.prioridad || 'Media',
              record.proxima_accion || null,
              record.notas_generales || null,
              record.pagina_web || null,
            ]
          );

          seenPhones.add(cleanPhone);
          insertados += 1;
        }

        res.json({
          insertados,
          omitidos_duplicados: omitidosDuplicados,
          errores,
        });
      } catch (err) {
        console.error('Error importando CSV CRM:', err);
        res.status(500).json({ error: 'Error al importar leads desde CSV.' });
      }
    }
  );

  // Obtener detalle de lead + historial de interacciones
  router.get('/leads/:id', async (req, res) => {
    try {
      const lead = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!lead) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }
      const interacciones = await all(
        'SELECT * FROM crm_interacciones WHERE lead_id = ? ORDER BY datetime(fecha) DESC, id DESC',
        [req.params.id]
      );
      res.json({ ...lead, interacciones });
    } catch (err) {
      console.error('Error obteniendo lead CRM:', err);
      res.status(500).json({ error: 'Error al obtener el lead.' });
    }
  });

  // Crear lead
  router.post('/leads', async (req, res) => {
    try {
      const clinicaNombre = cleanText(req.body?.clinica_nombre);
      const telefono = sanitizePhoneDigits(req.body?.telefono);

      if (!clinicaNombre || !telefono) {
        return res.status(400).json({
          error: 'Los campos clinica_nombre y telefono son obligatorios.',
        });
      }
      if (telefono.length < 7) {
        return res.status(400).json({
          error: 'El teléfono debe contener al menos 7 dígitos numéricos.',
        });
      }

      const result = await run(
        `INSERT INTO crm_leads (
          clinica_nombre, doctor_nombre, telefono, email, zona, direccion,
          estatus, sistema_actual, prioridad, proxima_accion, notas_generales, pagina_web,
          google_place_id, rating, user_ratings_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          clinicaNombre,
          cleanText(req.body?.doctor_nombre),
          telefono,
          cleanText(req.body?.email),
          cleanText(req.body?.zona),
          cleanText(req.body?.direccion),
          cleanText(req.body?.estatus) || 'Nuevo',
          cleanText(req.body?.sistema_actual),
          cleanText(req.body?.prioridad) || 'Media',
          cleanText(req.body?.proxima_accion),
          cleanText(req.body?.notas_generales),
          cleanText(req.body?.pagina_web),
          cleanText(req.body?.google_place_id),
          req.body?.rating !== undefined && req.body?.rating !== null ? Number(req.body.rating) : null,
          req.body?.user_ratings_total !== undefined && req.body?.user_ratings_total !== null
            ? Number(req.body.user_ratings_total)
            : null,
        ]
      );

      const created = await get('SELECT * FROM crm_leads WHERE id = ?', [result.lastID]);
      res.status(201).json(created);
    } catch (err) {
      console.error('Error creando lead CRM:', err);
      res.status(500).json({ error: 'Error al crear el lead.' });
    }
  });

  // Actualizar lead
  router.put('/leads/:id', async (req, res) => {
    try {
      const existing = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!existing) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }

      const pick = (field, fallback) =>
        Object.prototype.hasOwnProperty.call(req.body || {}, field)
          ? cleanText(req.body[field])
          : fallback;

      const clinicaNombre = pick('clinica_nombre', existing.clinica_nombre);
      const rawPhone = Object.prototype.hasOwnProperty.call(req.body || {}, 'telefono')
        ? sanitizePhoneDigits(req.body.telefono)
        : sanitizePhoneDigits(existing.telefono);
      if (!clinicaNombre || rawPhone.length < 7) {
        return res.status(400).json({
          error: 'Los campos clinica_nombre y telefono válido son obligatorios.',
        });
      }

      await run(
        `UPDATE crm_leads SET
          clinica_nombre = ?,
          doctor_nombre = ?,
          telefono = ?,
          email = ?,
          zona = ?,
          direccion = ?,
          estatus = ?,
          sistema_actual = ?,
          prioridad = ?,
          proxima_accion = ?,
          notas_generales = ?,
          pagina_web = ?
        WHERE id = ?`,
        [
          clinicaNombre,
          pick('doctor_nombre', existing.doctor_nombre),
          rawPhone,
          pick('email', existing.email),
          pick('zona', existing.zona),
          pick('direccion', existing.direccion),
          pick('estatus', existing.estatus) || 'Nuevo',
          pick('sistema_actual', existing.sistema_actual),
          pick('prioridad', existing.prioridad) || 'Media',
          pick('proxima_accion', existing.proxima_accion),
          pick('notas_generales', existing.notas_generales),
          pick('pagina_web', existing.pagina_web),
          req.params.id,
        ]
      );

      const updated = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      res.json(updated);
    } catch (err) {
      console.error('Error actualizando lead CRM:', err);
      res.status(500).json({ error: 'Error al actualizar el lead.' });
    }
  });

  // Cambio rápido de estatus (y opcionalmente proxima_accion)
  router.patch('/leads/:id/estatus', async (req, res) => {
    try {
      const estatus = cleanText(req.body?.estatus);
      if (!estatus) {
        return res.status(400).json({ error: 'El campo estatus es obligatorio.' });
      }

      const existing = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!existing) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }

      const proximaAccion = Object.prototype.hasOwnProperty.call(req.body || {}, 'proxima_accion')
        ? cleanText(req.body.proxima_accion)
        : existing.proxima_accion;

      await run('UPDATE crm_leads SET estatus = ?, proxima_accion = ? WHERE id = ?', [
        estatus,
        proximaAccion,
        req.params.id,
      ]);

      const updated = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      res.json(updated);
    } catch (err) {
      console.error('Error cambiando estatus de lead CRM:', err);
      res.status(500).json({ error: 'Error al actualizar el estatus del lead.' });
    }
  });

  // Eliminar lead (y en cascada sus interacciones)
  router.delete('/leads/:id', async (req, res) => {
    try {
      const result = await run('DELETE FROM crm_leads WHERE id = ?', [req.params.id]);
      if (result.changes === 0) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }
      res.json({ deleted: true, id: Number(req.params.id) });
    } catch (err) {
      console.error('Error eliminando lead CRM:', err);
      res.status(500).json({ error: 'Error al eliminar el lead.' });
    }
  });

  // Registrar interacción en un lead
  router.post('/leads/:id/interacciones', async (req, res) => {
    try {
      const lead = await get('SELECT id FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!lead) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }

      const rawTipo = cleanText(req.body?.tipo);
      const tipo = INTERACTION_TYPES.find(
        (t) => t.toLowerCase() === String(rawTipo || '').toLowerCase()
      );
      const resultado = cleanText(req.body?.resultado);

      if (!tipo) {
        return res.status(400).json({
          error: `Tipo de interacción inválido. Valores permitidos: ${INTERACTION_TYPES.join(', ')}.`,
        });
      }
      if (!resultado) {
        return res.status(400).json({ error: 'El campo resultado es obligatorio.' });
      }

      const fecha = cleanText(req.body?.fecha);
      const result = fecha
        ? await run(
            'INSERT INTO crm_interacciones (lead_id, tipo, resultado, fecha) VALUES (?, ?, ?, ?)',
            [req.params.id, tipo, resultado, fecha]
          )
        : await run(
            'INSERT INTO crm_interacciones (lead_id, tipo, resultado) VALUES (?, ?, ?)',
            [req.params.id, tipo, resultado]
          );

      const created = await get('SELECT * FROM crm_interacciones WHERE id = ?', [result.lastID]);
      res.status(201).json(created);
    } catch (err) {
      console.error('Error registrando interacción CRM:', err);
      res.status(500).json({ error: 'Error al registrar la interacción.' });
    }
  });

  // Buscador de prospectos vía Google Places API (New)
  router.post('/buscar-prospectos', async (req, res) => {
    try {
      const zona = cleanText(req.body?.zona) || 'Tecámac';
      const query = cleanText(req.body?.query) || 'clínica dental';
      const textQuery = `${query} en ${zona}, México`;

      const apiKey = (process.env.GOOGLE_PLACES_API_KEY || '').trim();
      if (!apiKey || apiKey === 'PON_AQUI_TU_API_KEY') {
        return res.status(400).json({
          error:
            'Falta configurar GOOGLE_PLACES_API_KEY con tu clave real en el archivo .env y reiniciar el servidor.',
        });
      }

      const placesResp = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.websiteUri',
        },
        body: JSON.stringify({
          textQuery,
          languageCode: process.env.GOOGLE_PLACES_LANG || 'es-419',
          regionCode: process.env.GOOGLE_PLACES_REGION || 'MX',
        }),
        signal: AbortSignal.timeout(12000),
      });

      const placesJson = await placesResp.json().catch(() => ({}));
      if (!placesResp.ok) {
        const safeMessage =
          placesJson?.error?.message ||
          `Google Places API (New) respondió con estado HTTP ${placesResp.status}.`;
        return res.status(502).json({ error: safeMessage });
      }

      const places = Array.isArray(placesJson.places) ? placesJson.places : [];
      const existingRows = await all('SELECT id, telefono FROM crm_leads');
      const existingSet = new Set(
        existingRows.map((r) => cleanPhone10(r.telefono)).filter(Boolean)
      );

      const results = places.map((place, idx) => {
        const rawPhone = place.nationalPhoneNumber || place.internationalPhoneNumber || '';
        const phone10 = cleanPhone10(rawPhone);
        return {
          key: `${phone10 || 'nophone'}-${idx}`,
          google_place_id: place.id || null,
          clinica_nombre: place.displayName?.text || 'Clínica Dental',
          direccion: place.formattedAddress || '',
          telefono: phone10,
          telefono_raw: rawPhone || null,
          rating: place.rating ?? null,
          user_ratings_total: place.userRatingCount ?? 0,
          pagina_web: place.websiteUri || null,
          yaExiste: Boolean(phone10 && existingSet.has(phone10)),
        };
      });

      res.json({ zona, query, textQuery, results });
    } catch (err) {
      console.error('Error buscando prospectos en Google Places (New):', err?.message || err);
      res.status(500).json({ error: 'Error al consultar Google Places API (New).' });
    }
  });

  // Obtener reseñas de Google Places para un Lead (con caché en SQLite y opción ?refresh=1)
  router.get('/leads/:id/resenas', async (req, res) => {
    try {
      const lead = await get('SELECT * FROM crm_leads WHERE id = ?', [req.params.id]);
      if (!lead) {
        return res.status(404).json({ error: 'Lead no encontrado.' });
      }

      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      if (!forceRefresh && lead.resenas_json) {
        try {
          const cached = JSON.parse(lead.resenas_json);
          return res.json({
            rating: lead.rating ?? null,
            user_ratings_total: lead.user_ratings_total ?? 0,
            reviews: Array.isArray(cached) ? cached : [],
            cached: true,
          });
        } catch {
          // fall through to fetch fresh
        }
      }

      const apiKey = (process.env.GOOGLE_PLACES_API_KEY || '').trim();
      if (!apiKey || apiKey === 'PON_AQUI_TU_API_KEY') {
        return res.status(400).json({
          error: 'Configura GOOGLE_PLACES_API_KEY en .env para consultar reseñas de Google.',
        });
      }

      const lang = process.env.GOOGLE_PLACES_LANG || 'es-419';
      let placeData = null;

      if (lead.google_place_id) {
        const detResp = await fetch(
          `https://places.googleapis.com/v1/places/${encodeURIComponent(lead.google_place_id)}?languageCode=${encodeURIComponent(lang)}`,
          {
            headers: {
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'id,rating,userRatingCount,reviews,websiteUri',
            },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (detResp.ok) {
          placeData = await detResp.json().catch(() => null);
        }
      }

      if (!placeData) {
        const textQuery = `${lead.clinica_nombre} ${lead.direccion || lead.zona || ''} México`.trim();
        const searchResp = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.id,places.rating,places.userRatingCount,places.reviews,places.websiteUri',
          },
          body: JSON.stringify({
            textQuery,
            languageCode: lang,
            regionCode: process.env.GOOGLE_PLACES_REGION || 'MX',
          }),
          signal: AbortSignal.timeout(12000),
        });
        const searchJson = await searchResp.json().catch(() => ({}));
        if (!searchResp.ok) {
          return res.status(502).json({
            error: searchJson?.error?.message || `Google Places respondió HTTP ${searchResp.status}.`,
          });
        }
        placeData = Array.isArray(searchJson.places) && searchJson.places.length > 0 ? searchJson.places[0] : null;
      }

      if (!placeData) {
        return res.json({ rating: lead.rating ?? null, user_ratings_total: lead.user_ratings_total ?? 0, reviews: [] });
      }

      const reviews = Array.isArray(placeData.reviews)
        ? placeData.reviews.map((rv) => ({
            author: rv.authorAttribution?.displayName || 'Usuario de Google',
            rating: rv.rating ?? null,
            relativeTime: rv.relativePublishTimeDescription || '',
            text: rv.text?.text || rv.originalText?.text || '',
          }))
        : [];

      const nextRating = placeData.rating ?? lead.rating ?? null;
      const nextCount = placeData.userRatingCount ?? lead.user_ratings_total ?? 0;
      const nextPlaceId = placeData.id || lead.google_place_id || null;
      const nextWeb = lead.pagina_web || placeData.websiteUri || null;

      await run(
        `UPDATE crm_leads SET
          google_place_id = COALESCE(?, google_place_id),
          rating = ?,
          user_ratings_total = ?,
          resenas_json = ?,
          pagina_web = COALESCE(pagina_web, ?)
        WHERE id = ?`,
        [nextPlaceId, nextRating, nextCount, JSON.stringify(reviews), nextWeb, lead.id]
      );

      res.json({
        rating: nextRating,
        user_ratings_total: nextCount,
        pagina_web: nextWeb,
        reviews,
        cached: false,
      });
    } catch (err) {
      console.error('Error consultando reseñas de Google Places:', err?.message || err);
      res.status(500).json({ error: 'Error al consultar reseñas de Google.' });
    }
  });

  return router;
}
