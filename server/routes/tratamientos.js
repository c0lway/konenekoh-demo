import express from 'express';

/**
 * Router for dental procedures catalog (/api/catalogos/tratamientos).
 */
export function createTratamientosRouter({ db, requireRoles }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    db.all('SELECT * FROM catalogo_tratamientos ORDER BY categoria, nombre', (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  router.post('/', requireRoles('admin', 'medico'), (req, res) => {
    const t = req.body;
    const sql = `
      INSERT INTO catalogo_tratamientos (codigo, nombre, categoria, precio, color_sugerido)
      VALUES (?, ?, ?, ?, ?)
    `;
    db.run(sql, [t.codigo, t.nombre, t.categoria, t.precio, t.color_sugerido || '#ef4444'], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, ...t });
    });
  });

  router.put('/:id', requireRoles('admin', 'medico'), (req, res) => {
    const { codigo, nombre, categoria, precio, color_sugerido } = req.body || {};
    if (!nombre || !String(nombre).trim()) {
      return res.status(400).json({ error: 'El nombre del procedimiento es obligatorio.' });
    }
    const sql = `
      UPDATE catalogo_tratamientos
      SET codigo = ?, nombre = ?, categoria = ?, precio = ?, color_sugerido = ?
      WHERE id = ?
    `;
    db.run(
      sql,
      [codigo || '', String(nombre).trim(), categoria || 'Operatoria', Number(precio) || 0, color_sugerido || '#ef4444', req.params.id],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Tratamiento no encontrado.' });
        res.json({ success: true, id: Number(req.params.id), codigo, nombre, categoria, precio: Number(precio) || 0, color_sugerido });
      }
    );
  });

  router.delete('/:id', requireRoles('admin', 'medico'), (req, res) => {
    db.run('DELETE FROM catalogo_tratamientos WHERE id = ?', [req.params.id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Tratamiento no encontrado.' });
      res.json({ success: true, deleted: this.changes });
    });
  });

  return router;
}
