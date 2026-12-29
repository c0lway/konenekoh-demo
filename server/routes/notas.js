import express from 'express';
import {
  computeNoteIntegrityHash,
  isNoteLocked,
  getNoteEditHoursRemaining,
  sealExpiredNotes,
} from '../compliance.js';

function formatNotaRow(row) {
  let adjuntos = [];
  try {
    adjuntos = typeof row.adjuntos_json === 'string' ? JSON.parse(row.adjuntos_json) : (row.adjuntos_json || []);
  } catch {
    adjuntos = [];
  }
  const locked = isNoteLocked(row);
  return {
    ...row,
    adjuntos,
    sellada: locked || Number(row.sellada) === 1 ? 1 : 0,
    bloqueada_edicion: locked,
    horas_restantes_edicion: getNoteEditHoursRemaining(row)
  };
}

/**
 * Router for clinical evolution notes (NOM-004 24h sealing window).
 */
export function createNotasRouter({ db, requireRoles, requireActiveLicense, logAudit }) {
  const router = express.Router();

  router.get('/patients/:id/notas', requireRoles('admin', 'medico'), async (req, res) => {
    const patientId = Number(req.params.id);
    try {
      await sealExpiredNotes(db, patientId);
    } catch {
      // Non-fatal
    }

    const sql = `
      SELECT n.*, l.nombre as sucursal_nombre
      FROM notas_evolucion n
      LEFT JOIN locations l ON n.location_id = l.id
      WHERE n.patient_id = ?
      ORDER BY n.fecha DESC, n.id DESC
    `;
    db.all(sql, [patientId], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json((rows || []).map(formatNotaRow));
    });
  });

  router.post('/patients/:id/notas', requireRoles('admin', 'medico'), requireActiveLicense, (req, res) => {
    const patientId = Number(req.params.id);
    const b = req.body || {};
    if (!b.nota || !String(b.nota).trim()) {
      return res.status(400).json({ error: 'El contenido de la nota clínica es obligatorio.' });
    }

    const nowIso = new Date().toISOString();
    const fecha = b.fecha || nowIso.split('T')[0];
    const doctorId = b.doctor_id || req.user?.doctor_id || null;
    const doctorNombre = b.doctor_nombre || req.user?.nombre || 'Especialista Tratante';
    const doctorCedula = b.doctor_cedula || '';
    const locationId = b.location_id || req.user?.location_id || 1;
    const adjuntos = Array.isArray(b.adjuntos) ? b.adjuntos : [];
    const selladaImmediate = b.sellar_inmediatamente ? 1 : 0;

    const noteData = {
      patient_id: patientId,
      doctor_id: doctorId,
      doctor_nombre: doctorNombre,
      doctor_cedula: doctorCedula,
      location_id: locationId,
      fecha,
      motivo_atencion: String(b.motivo_atencion || '').trim(),
      exploracion_clinica: String(b.exploracion_clinica || '').trim(),
      diagnostico: String(b.diagnostico || '').trim(),
      nota: String(b.nota).trim(),
      plan_tratamiento: String(b.plan_tratamiento || '').trim(),
      signos_vitales: String(b.signos_vitales || '').trim(),
      presupuesto_id: b.presupuesto_id ? Number(b.presupuesto_id) : null,
      created_at: nowIso,
    };
    const hashIntegridad = computeNoteIntegrityHash(noteData);

    const sql = `
      INSERT INTO notas_evolucion (
        patient_id, doctor_id, doctor_nombre, doctor_cedula, location_id, fecha,
        motivo_atencion, exploracion_clinica, diagnostico, nota, plan_tratamiento,
        signos_vitales, presupuesto_id, adjuntos_json, estatus, sellada, sellada_en,
        hash_integridad, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVA', ?, ?, ?, ?, ?)
    `;

    db.run(
      sql,
      [
        patientId, doctorId, doctorNombre, doctorCedula, locationId, fecha,
        noteData.motivo_atencion, noteData.exploracion_clinica, noteData.diagnostico,
        noteData.nota, noteData.plan_tratamiento, noteData.signos_vitales,
        noteData.presupuesto_id, JSON.stringify(adjuntos), selladaImmediate,
        selladaImmediate ? nowIso : null, hashIntegridad, nowIso, nowIso
      ],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const newId = this.lastID;
        logAudit(db, req, {
          accion: selladaImmediate ? 'NOTA_CREATE_SEALED' : 'NOTA_CREATE',
          recurso: 'nota_evolucion',
          recurso_id: newId,
          patient_id: patientId,
          detalles: { fecha, diagnostico: noteData.diagnostico, hash_integridad: hashIntegridad.slice(0, 16) }
        });
        db.get('SELECT n.*, l.nombre as sucursal_nombre FROM notas_evolucion n LEFT JOIN locations l ON n.location_id = l.id WHERE n.id = ?', [newId], (e2, row) => {
          if (e2 || !row) return res.status(201).json({ id: newId, success: true });
          res.status(201).json(formatNotaRow(row));
        });
      }
    );
  });

  router.put('/notas/:id', requireRoles('admin', 'medico'), (req, res) => {
    const notaId = Number(req.params.id);
    db.get('SELECT * FROM notas_evolucion WHERE id = ?', [notaId], (errSel, existing) => {
      if (errSel) return res.status(500).json({ error: errSel.message });
      if (!existing) return res.status(404).json({ error: 'Nota de evolución no encontrada.' });

      if (isNoteLocked(existing)) {
        return res.status(403).json({
          error: 'Esta nota clínica está sellada bajo la NOM-004-SSA3-2012 (>24 horas o firma cerrada) y ya no puede modificarse; agrega una nueva nota aclaratoria o anulación justificada.',
          code: 'NOTE_SEALED'
        });
      }

      const b = req.body || {};
      const updated = {
        ...existing,
        fecha: b.fecha !== undefined ? b.fecha : existing.fecha,
        motivo_atencion: b.motivo_atencion !== undefined ? String(b.motivo_atencion).trim() : existing.motivo_atencion,
        exploracion_clinica: b.exploracion_clinica !== undefined ? String(b.exploracion_clinica).trim() : existing.exploracion_clinica,
        diagnostico: b.diagnostico !== undefined ? String(b.diagnostico).trim() : existing.diagnostico,
        nota: b.nota !== undefined ? String(b.nota).trim() : existing.nota,
        plan_tratamiento: b.plan_tratamiento !== undefined ? String(b.plan_tratamiento).trim() : existing.plan_tratamiento,
        signos_vitales: b.signos_vitales !== undefined ? String(b.signos_vitales).trim() : existing.signos_vitales,
      };
      const adjuntosJson = b.adjuntos !== undefined ? JSON.stringify(b.adjuntos) : existing.adjuntos_json;
      const nextHash = computeNoteIntegrityHash(updated);
      const nowIso = new Date().toISOString();

      db.run(
        `
        UPDATE notas_evolucion SET
          fecha = ?, motivo_atencion = ?, exploracion_clinica = ?, diagnostico = ?,
          nota = ?, plan_tratamiento = ?, signos_vitales = ?, adjuntos_json = ?,
          hash_integridad = ?, updated_at = ?
        WHERE id = ?
        `,
        [
          updated.fecha, updated.motivo_atencion, updated.exploracion_clinica, updated.diagnostico,
          updated.nota, updated.plan_tratamiento, updated.signos_vitales, adjuntosJson,
          nextHash, nowIso, notaId
        ],
        function(errUpd) {
          if (errUpd) return res.status(500).json({ error: errUpd.message });
          logAudit(db, req, {
            accion: 'NOTA_UPDATE',
            recurso: 'nota_evolucion',
            recurso_id: notaId,
            patient_id: existing.patient_id,
            detalles: { hash_integridad: nextHash.slice(0, 16) }
          });
          db.get('SELECT n.*, l.nombre as sucursal_nombre FROM notas_evolucion n LEFT JOIN locations l ON n.location_id = l.id WHERE n.id = ?', [notaId], (e2, row) => {
            res.json(row ? formatNotaRow(row) : { success: true });
          });
        }
      );
    });
  });

  router.post('/notas/:id/sellar', requireRoles('admin', 'medico'), (req, res) => {
    const notaId = Number(req.params.id);
    db.get('SELECT * FROM notas_evolucion WHERE id = ?', [notaId], (errSel, existing) => {
      if (errSel) return res.status(500).json({ error: errSel.message });
      if (!existing) return res.status(404).json({ error: 'Nota de evolución no encontrada.' });

      const nowIso = new Date().toISOString();
      const integrityHash = existing.hash_integridad || computeNoteIntegrityHash(existing);

      db.run(
        `UPDATE notas_evolucion SET sellada = 1, sellada_en = COALESCE(sellada_en, ?), hash_integridad = ? WHERE id = ?`,
        [nowIso, integrityHash, notaId],
        function(errUpd) {
          if (errUpd) return res.status(500).json({ error: errUpd.message });
          logAudit(db, req, {
            accion: 'NOTA_SEAL',
            recurso: 'nota_evolucion',
            recurso_id: notaId,
            patient_id: existing.patient_id,
            detalles: { hash_integridad: integrityHash.slice(0, 16) }
          });
          db.get('SELECT n.*, l.nombre as sucursal_nombre FROM notas_evolucion n LEFT JOIN locations l ON n.location_id = l.id WHERE n.id = ?', [notaId], (e2, row) => {
            res.json(row ? formatNotaRow(row) : { success: true });
          });
        }
      );
    });
  });

  router.post('/notas/:id/anular', requireRoles('admin', 'medico'), (req, res) => {
    const notaId = Number(req.params.id);
    const motivo = String(req.body?.motivo || '').trim();
    if (motivo.length < 5) {
      return res.status(400).json({ error: 'Debes indicar un motivo clínico válido (mínimo 5 caracteres) para anular la nota.' });
    }

    db.get('SELECT * FROM notas_evolucion WHERE id = ?', [notaId], (errSel, existing) => {
      if (errSel) return res.status(500).json({ error: errSel.message });
      if (!existing) return res.status(404).json({ error: 'Nota de evolución no encontrada.' });

      const nowIso = new Date().toISOString();
      const anuladaPor = req.user?.nombre || req.user?.username || 'Especialista';
      const integrityHash = existing.hash_integridad || computeNoteIntegrityHash(existing);

      db.run(
        `UPDATE notas_evolucion SET estatus = 'ANULADA', sellada = 1, sellada_en = COALESCE(sellada_en, ?), hash_integridad = ?, motivo_anulacion = ?, anulada_por = ?, anulada_en = ? WHERE id = ?`,
        [nowIso, integrityHash, motivo, anuladaPor, nowIso, notaId],
        function(errUpd) {
          if (errUpd) return res.status(500).json({ error: errUpd.message });
          logAudit(db, req, {
            accion: 'NOTA_VOID',
            recurso: 'nota_evolucion',
            recurso_id: notaId,
            patient_id: existing.patient_id,
            detalles: { motivo, anulada_por: anuladaPor }
          });
          db.get('SELECT n.*, l.nombre as sucursal_nombre FROM notas_evolucion n LEFT JOIN locations l ON n.location_id = l.id WHERE n.id = ?', [notaId], (e2, row) => {
            res.json(row ? formatNotaRow(row) : { success: true });
          });
        }
      );
    });
  });

  return router;
}
