import express from 'express';
import {
  verifyAuditChain,
  createSqliteBackup,
  listBackups,
  getBackupFilePath,
} from '../compliance.js';

/**
 * Router for NOM-024 audit logs and SQLite backups (/api/admin).
 */
export function createComplianceRouter({ db, requireRoles, logAudit, backupScheduleConfig }) {
  const router = express.Router();

  router.get('/audit-logs', requireRoles('admin'), async (req, res) => {
    const { accion, recurso, username, patient_id, limit } = req.query;
    const maxRows = Math.min(Math.max(Number(limit) || 100, 1), 500);

    let sql = 'SELECT * FROM audit_logs WHERE 1=1';
    const params = [];

    if (accion) {
      sql += ' AND accion = ?';
      params.push(String(accion));
    }
    if (recurso) {
      sql += ' AND recurso = ?';
      params.push(String(recurso));
    }
    if (username) {
      sql += ' AND LOWER(username) LIKE LOWER(?)';
      params.push(`%${String(username).trim()}%`);
    }
    if (patient_id) {
      sql += ' AND patient_id = ?';
      params.push(Number(patient_id));
    }

    sql += ' ORDER BY id DESC LIMIT ?';
    params.push(maxRows);

    try {
      const [rows, integrity] = await Promise.all([
        new Promise((resolve, reject) => db.all(sql, params, (e, r) => (e ? reject(e) : resolve(r || [])))),
        verifyAuditChain(db)
      ]);
      res.json({ logs: rows, integrity });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/backups', requireRoles('admin'), async (req, res) => {
    try {
      const [backups, migrations] = await Promise.all([
        listBackups(),
        new Promise((resolve) => db.all('SELECT * FROM schema_migrations ORDER BY version ASC', (e, r) => resolve(r || [])))
      ]);
      res.json({
        backups,
        schedule: backupScheduleConfig,
        migrations
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/backups/run', requireRoles('admin'), async (req, res) => {
    try {
      const backup = await createSqliteBackup(db, 'manual');
      await logAudit(db, req, {
        accion: 'BACKUP_CREATE',
        recurso: 'backup',
        recurso_id: backup.filename,
        detalles: { size_bytes: backup.size_bytes, sha256: backup.sha256 }
      });
      res.status(201).json({ success: true, backup });
    } catch (err) {
      res.status(500).json({ error: err.message || 'No se pudo generar el respaldo SQLite.' });
    }
  });

  router.get('/backups/:filename/download', requireRoles('admin'), (req, res) => {
    const fullPath = getBackupFilePath(req.params.filename);
    if (!fullPath) {
      return res.status(404).json({ error: 'Respaldo no encontrado o nombre de archivo inválido.' });
    }
    logAudit(db, req, {
      accion: 'BACKUP_DOWNLOAD',
      recurso: 'backup',
      recurso_id: req.params.filename
    });
    res.download(fullPath, req.params.filename);
  });

  return router;
}
