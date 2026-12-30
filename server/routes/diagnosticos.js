import express from 'express';
import {
  VALID_FDI_TEETH,
  validarCompatibilidadCie10,
} from '../seeds/cie10OdontologicoSeed.js';

function normalizeSearchText(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function formatDiagnosticoRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    paciente_id: row.paciente_id,
    catalogo_cie10_id: row.catalogo_cie10_id,
    codigo: row.codigo,
    descripcion: row.descripcion,
    categoria: row.categoria,
    sexo_aplicable: row.sexo_aplicable,
    edad_minima: Number(row.edad_minima ?? 0),
    edad_maxima: Number(row.edad_maxima ?? 120),
    edad_minima_meses: Number(row.edad_minima_meses ?? 0),
    organo_dentario_fdi: row.organo_dentario_fdi || null,
    notas_clinicas: row.notas_clinicas,
    tipo_diagnostico: row.tipo_diagnostico,
    fecha_registro: row.fecha_registro,
    odontologo_id: row.odontologo_id ?? null,
    odontologo_nombre: row.odontologo_nombre || row.doctor_catalogo_nombre || 'Odontólogo tratante',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const DIAGNOSTICO_SELECT_SQL = `
  SELECT
    pd.*,
    c.codigo,
    c.descripcion,
    c.categoria,
    c.sexo_aplicable,
    c.edad_minima,
    c.edad_maxima,
    c.edad_minima_meses,
    d.nombre AS doctor_catalogo_nombre
  FROM paciente_diagnosticos pd
  INNER JOIN catalogo_cie10 c ON pd.catalogo_cie10_id = c.id
  LEFT JOIN doctors d ON pd.odontologo_id = d.id
`;

/**
 * Router para Catálogo CIE-10 Odontológico y Diagnósticos de Pacientes (NOM-004 / NOM-013 / NOM-024).
 */
export function createDiagnosticosRouter({ db, requireRoles, requireActiveLicense, logAudit }) {
  const router = express.Router();

  // Buscar catálogo CIE-10 (código con/sin punto, descripción o categoría)
  router.get('/catalogo-cie10', requireRoles('admin', 'medico'), async (req, res) => {
    try {
      const qRaw = String(req.query.q || '').trim();
      const categoria = String(req.query.categoria || '').trim();
      const soloActivos = String(req.query.activo ?? '1') !== '0';
      const limit = Math.min(Math.max(Number(req.query.limit || 150), 1), 300);

      const where = [];
      const params = [];
      if (soloActivos) {
        where.push('activo = 1');
      }
      if (categoria) {
        where.push('categoria = ?');
        params.push(categoria);
      }

      const sql = `
        SELECT id, codigo, descripcion, categoria, sexo_aplicable, edad_minima, edad_maxima, edad_minima_meses, activo
        FROM catalogo_cie10
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY codigo ASC
      `;
      let rows = await dbAll(db, sql, params);

      if (qRaw) {
        const qNorm = normalizeSearchText(qRaw);
        const qNoDot = qNorm.replace(/\./g, '');
        rows = rows.filter((r) => {
          const codeNorm = normalizeSearchText(r.codigo);
          const codeNoDot = codeNorm.replace(/\./g, '');
          const descNorm = normalizeSearchText(r.descripcion);
          const catNorm = normalizeSearchText(r.categoria);
          return (
            codeNorm.includes(qNorm) ||
            codeNoDot.includes(qNoDot) ||
            descNorm.includes(qNorm) ||
            catNorm.includes(qNorm)
          );
        });
      }

      res.json(rows.slice(0, limit));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Listar diagnósticos cronológicos de un paciente
  router.get('/patients/:id/diagnosticos', requireRoles('admin', 'medico'), async (req, res) => {
    try {
      const patientId = Number(req.params.id);
      if (!Number.isInteger(patientId) || patientId <= 0) {
        return res.status(400).json({ error: 'ID de paciente inválido.' });
      }
      const rows = await dbAll(
        db,
        `${DIAGNOSTICO_SELECT_SQL} WHERE pd.paciente_id = ? ORDER BY pd.fecha_registro DESC, pd.id DESC`,
        [patientId]
      );
      res.json(rows.map(formatDiagnosticoRow));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Registrar nuevo diagnóstico CIE-10 con validación NOM-024
  router.post('/patients/:id/diagnosticos', requireRoles('admin', 'medico'), requireActiveLicense, async (req, res) => {
    try {
      const patientId = Number(req.params.id);
      if (!Number.isInteger(patientId) || patientId <= 0) {
        return res.status(400).json({ error: 'ID de paciente inválido.' });
      }

      const patient = await dbGet(
        db,
        'SELECT id, nombre, fecha_nacimiento, genero FROM patients WHERE id = ?',
        [patientId]
      );
      if (!patient) {
        return res.status(404).json({ error: 'Paciente no encontrado.' });
      }

      const b = req.body || {};
      const cie10Id = b.catalogo_cie10_id ? Number(b.catalogo_cie10_id) : null;
      const codigoStr = b.codigo ? String(b.codigo).trim().toUpperCase() : null;

      let cie10 = null;
      if (cie10Id) {
        cie10 = await dbGet(db, 'SELECT * FROM catalogo_cie10 WHERE id = ? AND activo = 1', [cie10Id]);
      } else if (codigoStr) {
        cie10 = await dbGet(db, 'SELECT * FROM catalogo_cie10 WHERE UPPER(codigo) = ? AND activo = 1', [codigoStr]);
      }
      if (!cie10) {
        return res.status(400).json({
          error: 'Debes seleccionar un diagnóstico válido del catálogo oficial CIE-10.',
          code: 'CIE10_NOT_FOUND',
        });
      }

      const tipoDiagnostico = String(b.tipo_diagnostico || 'Presuntivo').trim();
      if (tipoDiagnostico !== 'Presuntivo' && tipoDiagnostico !== 'Definitivo') {
        return res.status(400).json({ error: 'El tipo de diagnóstico debe ser Presuntivo o Definitivo.' });
      }

      const notasClinicas = String(b.notas_clinicas || '').trim();
      if (notasClinicas.length < 3) {
        return res.status(400).json({
          error: 'La descripción clínica / evolución es obligatoria conforme a la NOM-024 (mínimo 3 caracteres).',
          code: 'NOM024_NOTES_REQUIRED',
        });
      }

      const fdiRaw = b.organo_dentario_fdi !== undefined && b.organo_dentario_fdi !== null
        ? String(b.organo_dentario_fdi).trim()
        : '';
      if (fdiRaw && !VALID_FDI_TEETH.has(fdiRaw)) {
        return res.status(400).json({
          error: `Órgano dentario FDI inválido ("${fdiRaw}"). Usa nomenclatura FDI válida (11-48 o 51-85).`,
          code: 'INVALID_FDI_TOOTH',
        });
      }

      const compat = validarCompatibilidadCie10(cie10, patient);
      if (!compat.valid) {
        return res.status(400).json({
          error: compat.errors.join(' '),
          code: 'NOM024_CIE10_INCOMPATIBLE',
          details: compat,
        });
      }

      const fechaRegistro = String(b.fecha_registro || new Date().toISOString().split('T')[0]).trim();
      const odontologoId = b.odontologo_id ?? req.user?.doctor_id ?? null;
      const odontologoNombre = String(b.odontologo_nombre || req.user?.nombre || 'Odontólogo tratante').trim();
      const nowIso = new Date().toISOString();

      const insertRes = await dbRun(
        db,
        `
        INSERT INTO paciente_diagnosticos (
          paciente_id, catalogo_cie10_id, organo_dentario_fdi, notas_clinicas,
          tipo_diagnostico, fecha_registro, odontologo_id, odontologo_nombre,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          patientId,
          cie10.id,
          fdiRaw || null,
          notasClinicas,
          tipoDiagnostico,
          fechaRegistro,
          odontologoId,
          odontologoNombre,
          nowIso,
          nowIso,
        ]
      );

      logAudit(db, req, {
        accion: 'DIAGNOSTICO_CREATE',
        recurso: 'paciente_diagnostico',
        recurso_id: insertRes.lastID,
        patient_id: patientId,
        detalles: {
          codigo: cie10.codigo,
          tipo_diagnostico: tipoDiagnostico,
          organo_dentario_fdi: fdiRaw || null,
        },
      });

      const created = await dbGet(db, `${DIAGNOSTICO_SELECT_SQL} WHERE pd.id = ?`, [insertRes.lastID]);
      res.status(201).json(formatDiagnosticoRow(created));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Actualizar diagnóstico existente con re-validación NOM-024
  router.put('/diagnosticos/:id', requireRoles('admin', 'medico'), requireActiveLicense, async (req, res) => {
    try {
      const diagId = Number(req.params.id);
      if (!Number.isInteger(diagId) || diagId <= 0) {
        return res.status(400).json({ error: 'ID de diagnóstico inválido.' });
      }

      const existing = await dbGet(db, 'SELECT * FROM paciente_diagnosticos WHERE id = ?', [diagId]);
      if (!existing) {
        return res.status(404).json({ error: 'Diagnóstico no encontrado.' });
      }

      const patient = await dbGet(
        db,
        'SELECT id, nombre, fecha_nacimiento, genero FROM patients WHERE id = ?',
        [existing.paciente_id]
      );
      if (!patient) {
        return res.status(404).json({ error: 'Paciente asociado no encontrado.' });
      }

      const b = req.body || {};
      let nextCie10Id = existing.catalogo_cie10_id;
      if (b.catalogo_cie10_id !== undefined) {
        nextCie10Id = Number(b.catalogo_cie10_id);
      } else if (b.codigo) {
        const byCode = await dbGet(db, 'SELECT id FROM catalogo_cie10 WHERE UPPER(codigo) = ? AND activo = 1', [String(b.codigo).trim().toUpperCase()]);
        if (!byCode) {
          return res.status(400).json({ error: 'Código CIE-10 inválido o inactivo.', code: 'CIE10_NOT_FOUND' });
        }
        nextCie10Id = byCode.id;
      }

      const cie10 = await dbGet(db, 'SELECT * FROM catalogo_cie10 WHERE id = ? AND activo = 1', [nextCie10Id]);
      if (!cie10) {
        return res.status(400).json({ error: 'Código CIE-10 inválido o inactivo.', code: 'CIE10_NOT_FOUND' });
      }

      const nextTipo = b.tipo_diagnostico !== undefined
        ? String(b.tipo_diagnostico).trim()
        : existing.tipo_diagnostico;
      if (nextTipo !== 'Presuntivo' && nextTipo !== 'Definitivo') {
        return res.status(400).json({ error: 'El tipo de diagnóstico debe ser Presuntivo o Definitivo.' });
      }

      const nextNotas = b.notas_clinicas !== undefined
        ? String(b.notas_clinicas).trim()
        : existing.notas_clinicas;
      if (nextNotas.length < 3) {
        return res.status(400).json({
          error: 'La descripción clínica / evolución es obligatoria conforme a la NOM-024 (mínimo 3 caracteres).',
          code: 'NOM024_NOTES_REQUIRED',
        });
      }

      let nextFdi = existing.organo_dentario_fdi;
      if (b.organo_dentario_fdi !== undefined) {
        const fdiTrim = b.organo_dentario_fdi === null ? '' : String(b.organo_dentario_fdi).trim();
        if (fdiTrim && !VALID_FDI_TEETH.has(fdiTrim)) {
          return res.status(400).json({
            error: `Órgano dentario FDI inválido ("${fdiTrim}"). Usa nomenclatura FDI válida (11-48 o 51-85).`,
            code: 'INVALID_FDI_TOOTH',
          });
        }
        nextFdi = fdiTrim || null;
      }

      const compat = validarCompatibilidadCie10(cie10, patient);
      if (!compat.valid) {
        return res.status(400).json({
          error: compat.errors.join(' '),
          code: 'NOM024_CIE10_INCOMPATIBLE',
          details: compat,
        });
      }

      const nextFecha = b.fecha_registro !== undefined ? String(b.fecha_registro).trim() : existing.fecha_registro;
      const nowIso = new Date().toISOString();

      await dbRun(
        db,
        `
        UPDATE paciente_diagnosticos SET
          catalogo_cie10_id = ?,
          organo_dentario_fdi = ?,
          notas_clinicas = ?,
          tipo_diagnostico = ?,
          fecha_registro = ?,
          updated_at = ?
        WHERE id = ?
        `,
        [cie10.id, nextFdi, nextNotas, nextTipo, nextFecha, nowIso, diagId]
      );

      logAudit(db, req, {
        accion: 'DIAGNOSTICO_UPDATE',
        recurso: 'paciente_diagnostico',
        recurso_id: diagId,
        patient_id: existing.paciente_id,
        detalles: {
          codigo: cie10.codigo,
          tipo_diagnostico: nextTipo,
          organo_dentario_fdi: nextFdi,
        },
      });

      const updated = await dbGet(db, `${DIAGNOSTICO_SELECT_SQL} WHERE pd.id = ?`, [diagId]);
      res.json(formatDiagnosticoRow(updated));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Eliminar diagnóstico
  router.delete('/diagnosticos/:id', requireRoles('admin', 'medico'), requireActiveLicense, async (req, res) => {
    try {
      const diagId = Number(req.params.id);
      if (!Number.isInteger(diagId) || diagId <= 0) {
        return res.status(400).json({ error: 'ID de diagnóstico inválido.' });
      }

      const existing = await dbGet(db, `${DIAGNOSTICO_SELECT_SQL} WHERE pd.id = ?`, [diagId]);
      if (!existing) {
        return res.status(404).json({ error: 'Diagnóstico no encontrado.' });
      }

      await dbRun(db, 'DELETE FROM paciente_diagnosticos WHERE id = ?', [diagId]);

      logAudit(db, req, {
        accion: 'DIAGNOSTICO_DELETE',
        recurso: 'paciente_diagnostico',
        recurso_id: diagId,
        patient_id: existing.paciente_id,
        detalles: { codigo: existing.codigo },
      });

      res.json({ success: true, id: diagId });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
