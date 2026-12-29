import express from 'express';

function parseMedicamentos(raw) {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : (raw || []);
  } catch {
    return [];
  }
}

/**
 * Router for medical/dental prescriptions (NOM-004 soft-void).
 */
export function createRecetasRouter({ db, requireRoles, logAudit }) {
  const router = express.Router();

  router.get('/recetas', (req, res) => {
    const { location_id } = req.query;
    let sql = `
      SELECT r.*, pt.nombre as paciente_nombre, pt.expediente, pt.fecha_nacimiento, pt.telefono as paciente_telefono,
             l.nombre as sucursal_nombre, l.color as sucursal_color, l.direccion as sucursal_direccion, l.telefono as sucursal_telefono
      FROM recetas r
      JOIN patients pt ON r.patient_id = pt.id
      LEFT JOIN locations l ON r.location_id = l.id
    `;
    const params = [];
    if (location_id && location_id !== 'all') {
      sql += ` WHERE r.location_id = ?`;
      params.push(Number(location_id));
    }
    sql += ` ORDER BY r.id DESC LIMIT 200`;

    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows.map((row) => ({ ...row, medicamentos: parseMedicamentos(row.medicamentos_json) })));
    });
  });

  router.get('/patients/:id/recetas', (req, res) => {
    const sql = `
      SELECT r.*, pt.nombre as paciente_nombre, pt.fecha_nacimiento, pt.expediente, pt.telefono as paciente_telefono,
             l.nombre as sucursal_nombre, l.direccion as sucursal_direccion, l.telefono as sucursal_telefono
      FROM recetas r
      JOIN patients pt ON r.patient_id = pt.id
      LEFT JOIN locations l ON r.location_id = l.id
      WHERE r.patient_id = ?
      ORDER BY r.id DESC
    `;
    db.all(sql, [req.params.id], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows.map((row) => ({ ...row, medicamentos: parseMedicamentos(row.medicamentos_json) })));
    });
  });

  router.get('/recetas/:id', (req, res) => {
    const sql = `
      SELECT r.*, pt.nombre as paciente_nombre, pt.fecha_nacimiento, pt.expediente, pt.telefono as paciente_telefono,
             l.nombre as sucursal_nombre, l.direccion as sucursal_direccion, l.telefono as sucursal_telefono
      FROM recetas r
      JOIN patients pt ON r.patient_id = pt.id
      LEFT JOIN locations l ON r.location_id = l.id
      WHERE r.id = ?
    `;
    db.get(sql, [req.params.id], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Receta no encontrada' });
      res.json({ ...row, medicamentos: parseMedicamentos(row.medicamentos_json) });
    });
  });

  router.post('/patients/:id/recetas', requireRoles('admin', 'medico'), (req, res) => {
    const patientId = req.params.id;
    const {
      folio, fecha, doctor, cedula, diagnostico, peso, talla, temperatura, alergias,
      medicamentos, indicaciones_generales, location_id
    } = req.body;

    const finalFolio = folio || `REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const finalFecha = fecha || new Date().toISOString().split('T')[0];
    const medJson = JSON.stringify(medicamentos || []);

    const sql = `
      INSERT INTO recetas (
        patient_id, folio, fecha, doctor, cedula, diagnostico,
        peso, talla, temperatura, alergias, medicamentos_json, indicaciones_generales, location_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = [
      patientId,
      finalFolio,
      finalFecha,
      doctor || 'Dra. Rebeca Aguilar Ramos',
      cedula || 'Céd. Prof. 8472910 UNAM',
      diagnostico || '',
      peso || '',
      talla || '',
      temperatura || '',
      alergias || '',
      medJson,
      indicaciones_generales || '',
      location_id || 1
    ];

    db.run(sql, params, function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const newId = this.lastID;
      logAudit(db, req, {
        accion: 'RECETA_CREATE',
        recurso: 'receta',
        recurso_id: newId,
        patient_id: Number(patientId),
        detalles: { folio: finalFolio, doctor: doctor || 'Dra. Rebeca Aguilar Ramos' }
      });
      res.status(201).json({
        id: newId,
        patient_id: Number(patientId),
        folio: finalFolio,
        fecha: finalFecha,
        doctor: doctor || 'Dra. Rebeca Aguilar Ramos',
        cedula: cedula || 'Céd. Prof. 8472910 UNAM',
        diagnostico: diagnostico || '',
        peso: peso || '',
        talla: talla || '',
        temperatura: temperatura || '',
        alergias: alergias || '',
        medicamentos: medicamentos || [],
        indicaciones_generales: indicaciones_generales || '',
        location_id: location_id || 1,
        estatus: 'ACTIVA'
      });
    });
  });

  function handleVoidReceta(req, res) {
    const recetaId = req.params.id;
    const motivo = String(req.body?.motivo || req.query?.motivo || 'Anulación clínica solicitada por el médico prescriptor').trim();
    const anuladaPor = req.user?.nombre || req.user?.username || 'Médico';
    const anuladaEn = new Date().toISOString();

    db.get('SELECT * FROM recetas WHERE id = ?', [recetaId], (errSel, receta) => {
      if (errSel) return res.status(500).json({ error: errSel.message });
      if (!receta) return res.status(404).json({ error: 'Receta no encontrada.' });

      db.run(
        `UPDATE recetas SET estatus = 'ANULADA', motivo_anulacion = ?, anulada_por = ?, anulada_en = ? WHERE id = ?`,
        [motivo, anuladaPor, anuladaEn, recetaId],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          logAudit(db, req, {
            accion: 'RECETA_VOID',
            recurso: 'receta',
            recurso_id: recetaId,
            patient_id: receta.patient_id,
            detalles: { folio: receta.folio, motivo, anulada_por: anuladaPor }
          });
          res.json({
            success: true,
            id: Number(recetaId),
            estatus: 'ANULADA',
            motivo_anulacion: motivo,
            anulada_por: anuladaPor,
            anulada_en: anuladaEn
          });
        }
      );
    });
  }

  router.post('/recetas/:id/anular', requireRoles('admin', 'medico'), handleVoidReceta);
  router.delete('/recetas/:id', requireRoles('admin', 'medico'), handleVoidReceta);

  return router;
}
