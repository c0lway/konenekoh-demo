import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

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

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Router del Control de Cambios y Versiones de Actualización (aislado en vendor-crm).
 */
export function createChangelogRouter(db, { rootDir, releasesDir }) {
  const router = express.Router();
  const { all, get, run } = createDbHelpers(db);

  router.get('/', async (req, res) => {
    try {
      const { canal, estado, q } = req.query;
      const conditions = [];
      const params = [];

      if (canal && canal !== 'Todos') {
        conditions.push('canal = ?');
        params.push(String(canal).trim());
      }
      if (estado && estado !== 'Todos') {
        conditions.push('estado = ?');
        params.push(String(estado).trim());
      }
      if (q) {
        const like = `%${String(q).trim()}%`;
        conditions.push('(version LIKE ? OR titulo LIKE ? OR descripcion LIKE ? OR archivos_afectados LIKE ?)');
        params.push(like, like, like, like);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const items = await all(
        `SELECT * FROM release_changelog ${whereClause} ORDER BY version DESC, id DESC`,
        params
      );

      const pkg = readJsonSafe(path.join(rootDir, 'package.json'));
      const pruebasManifest = readJsonSafe(path.join(releasesDir, 'pruebas', 'manifest.json'));
      const estableManifest = readJsonSafe(path.join(releasesDir, 'estable', 'manifest.json'));

      res.json({
        items,
        currentCodeVersion: pkg?.version || '2.5.2',
        liveFeeds: {
          pruebas: pruebasManifest
            ? {
                version: pruebasManifest.version,
                releaseDate: pruebasManifest.releaseDate,
                bundleFileName: pruebasManifest.bundleFileName,
                sizeBytes: pruebasManifest.sizeBytes,
              }
            : null,
          estable: estableManifest
            ? {
                version: estableManifest.version,
                releaseDate: estableManifest.releaseDate,
                bundleFileName: estableManifest.bundleFileName,
                sizeBytes: estableManifest.sizeBytes,
              }
            : null,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Error consultando control de cambios.' });
    }
  });

  router.post('/', async (req, res) => {
    try {
      const {
        version,
        canal = 'pruebas',
        tipo_cambio = 'Nueva función',
        titulo,
        descripcion = '',
        archivos_afectados = '',
        migracion_segura = true,
        estado = 'En desarrollo',
        notas_despliegue = '',
      } = req.body || {};

      if (!String(version || '').trim() || !String(titulo || '').trim()) {
        return res.status(400).json({ error: 'Versión y título son obligatorios.' });
      }

      const ins = await run(
        `INSERT INTO release_changelog (
          version, canal, tipo_cambio, titulo, descripcion,
          archivos_afectados, migracion_segura, estado, notas_despliegue
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(version).trim().replace(/^v/i, ''),
          String(canal).trim(),
          String(tipo_cambio).trim(),
          String(titulo).trim(),
          String(descripcion || '').trim(),
          String(archivos_afectados || '').trim(),
          migracion_segura ? 1 : 0,
          String(estado).trim(),
          String(notas_despliegue || '').trim(),
        ]
      );

      const created = await get('SELECT * FROM release_changelog WHERE id = ?', [ins.lastID]);
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Error guardando registro de cambio.' });
    }
  });

  router.put('/:id', async (req, res) => {
    try {
      const existing = await get('SELECT * FROM release_changelog WHERE id = ?', [req.params.id]);
      if (!existing) return res.status(404).json({ error: 'Registro no encontrado.' });

      const b = req.body || {};
      await run(
        `UPDATE release_changelog SET
          version = ?,
          canal = ?,
          tipo_cambio = ?,
          titulo = ?,
          descripcion = ?,
          archivos_afectados = ?,
          migracion_segura = ?,
          estado = ?,
          notas_despliegue = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
        [
          b.version !== undefined ? String(b.version).trim().replace(/^v/i, '') : existing.version,
          b.canal !== undefined ? String(b.canal).trim() : existing.canal,
          b.tipo_cambio !== undefined ? String(b.tipo_cambio).trim() : existing.tipo_cambio,
          b.titulo !== undefined ? String(b.titulo).trim() : existing.titulo,
          b.descripcion !== undefined ? String(b.descripcion).trim() : existing.descripcion,
          b.archivos_afectados !== undefined ? String(b.archivos_afectados).trim() : existing.archivos_afectados,
          b.migracion_segura !== undefined ? (b.migracion_segura ? 1 : 0) : existing.migracion_segura,
          b.estado !== undefined ? String(b.estado).trim() : existing.estado,
          b.notas_despliegue !== undefined ? String(b.notas_despliegue).trim() : existing.notas_despliegue,
          req.params.id,
        ]
      );

      const updated = await get('SELECT * FROM release_changelog WHERE id = ?', [req.params.id]);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Error actualizando cambio.' });
    }
  });

  router.delete('/:id', async (req, res) => {
    try {
      const resDel = await run('DELETE FROM release_changelog WHERE id = ?', [req.params.id]);
      if (resDel.changes === 0) return res.status(404).json({ error: 'Registro no encontrado.' });
      res.json({ deleted: true, id: Number(req.params.id) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Error eliminando cambio.' });
    }
  });

  return router;
}
