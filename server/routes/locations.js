import express from 'express';

/**
 * Router for clinic locations (/api/locations).
 */
export function createLocationsRouter({ db, requireRoles, logAudit }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const includeAll = req.query.all === 'true' || req.query.includeInactive === 'true';
    const sql = `
      SELECT l.*,
        (SELECT COUNT(*) FROM patients WHERE location_id = l.id) as total_pacientes,
        (SELECT COUNT(*) FROM consultas WHERE location_id = l.id AND fecha = date('now', 'localtime')) as citas_hoy
      FROM locations l
      ${includeAll ? '' : 'WHERE l.activo = 1'}
      ORDER BY l.id ASC
    `;
    db.all(sql, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  router.post('/', requireRoles('admin'), (req, res) => {
    const { nombre, codigo, direccion, telefono, color, horarios } = req.body;
    if (!nombre || !codigo) {
      return res.status(400).json({ error: 'Nombre y código de sucursal son requeridos' });
    }
    const cleanCode = codigo.toUpperCase().trim();
    const serializedHorarios = horarios
      ? (typeof horarios === 'string' ? horarios : JSON.stringify(horarios))
      : null;
    const sql = `
      INSERT INTO locations (nombre, codigo, direccion, telefono, color, activo, horarios)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `;
    db.run(sql, [nombre.trim(), cleanCode, direccion || '', telefono || '', color || '#06b6d4', serializedHorarios], function(err) {
      if (err) {
        if (err.message && err.message.includes('UNIQUE')) {
          return res.status(409).json({ error: `Ya existe una sucursal con el código "${cleanCode}".` });
        }
        return res.status(500).json({ error: err.message });
      }
      const newLocId = this.lastID;
      db.run(`
        INSERT OR IGNORE INTO inventario_sedes (producto_id, location_id, cantidad, stock_minimo)
        SELECT id, ?, 0, 5 FROM catalogo_productos
      `, [newLocId], (seedErr) => {
        if (seedErr) console.error('Error auto-seeding inventory for new location:', seedErr);
        logAudit(db, req, {
          accion: 'LOCATION_CREATE',
          recurso: 'location',
          recurso_id: newLocId,
          detalles: { nombre: nombre.trim(), codigo: cleanCode }
        });
        res.status(201).json({
          id: newLocId,
          nombre: nombre.trim(),
          codigo: cleanCode,
          direccion: direccion || '',
          telefono: telefono || '',
          color: color || '#06b6d4',
          activo: 1,
          horarios: serializedHorarios
        });
      });
    });
  });

  router.put('/:id', requireRoles('admin'), (req, res) => {
    const { nombre, codigo, direccion, telefono, color, activo, horarios } = req.body;
    const serializedHorarios = horarios !== undefined
      ? (horarios === null ? null : (typeof horarios === 'string' ? horarios : JSON.stringify(horarios)))
      : null;
    const sql = `
      UPDATE locations SET
        nombre = COALESCE(?, nombre),
        codigo = COALESCE(?, codigo),
        direccion = COALESCE(?, direccion),
        telefono = COALESCE(?, telefono),
        color = COALESCE(?, color),
        activo = COALESCE(?, activo),
        horarios = COALESCE(?, horarios)
      WHERE id = ?
    `;
    db.run(sql, [
      nombre,
      codigo ? codigo.toUpperCase().trim() : null,
      direccion,
      telefono,
      color,
      activo !== undefined ? (activo ? 1 : 0) : null,
      serializedHorarios,
      req.params.id
    ], function(err) {
      if (err) {
        if (err.message && err.message.includes('UNIQUE')) {
          return res.status(409).json({ error: 'Ya existe otra sucursal con ese código.' });
        }
        return res.status(500).json({ error: err.message });
      }
      res.json({ success: true, updated: this.changes });
    });
  });

  router.delete('/:id', requireRoles('admin'), (req, res) => {
    const id = req.params.id;
    db.get('SELECT COUNT(*) as count FROM patients WHERE location_id = ?', [id], (err1, r1) => {
      if (err1) return res.status(500).json({ error: err1.message });
      if (r1 && r1.count > 0) {
        db.run('UPDATE locations SET activo = 0 WHERE id = ?', [id], function(err2) {
          if (err2) return res.status(500).json({ error: err2.message });
          return res.json({
            success: true,
            softDeleted: true,
            message: `La sucursal tiene ${r1.count} paciente(s) asignados, por lo que fue desactivada en lugar de eliminarse.`
          });
        });
      } else {
        db.run('DELETE FROM locations WHERE id = ?', [id], function(err2) {
          if (err2) return res.status(500).json({ error: err2.message });
          db.run('DELETE FROM inventario_sedes WHERE location_id = ?', [id], () => {});
          return res.json({ success: true, hardDeleted: true });
        });
      }
    });
  });

  return router;
}
