import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sqlite3 from 'sqlite3';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'konenekoh-dr-drill-'));
const testDbPath = path.join(tempRoot, 'konenekoh_live.db');
const backupsDir = path.join(tempRoot, 'backups');
const uploadsDir = path.join(tempRoot, 'uploads');

process.env.KONENEKOH_NO_LISTEN = '1';
process.env.KONENEKOH_DB_PATH = testDbPath;
process.env.KONENEKOH_BACKUPS_DIR = backupsDir;
process.env.KONENEKOH_UPLOADS_DIR = uploadsDir;
process.env.KONENEKOH_AUTH_SECRET = 'dr-drill-secret-key-64-characters-long-0123456789abcdef0123456789';

const { db, initDatabase } = await import('../server/db.js');
initDatabase();
const {
  createSqliteBackup,
  logAudit,
  verifyAuditChain,
  computeNoteIntegrityHash,
} = await import('../server/compliance.js');
const {
  validateBackupFile,
  restoreBackupToDatabase,
} = await import('../server/restoreBackup.js');

function runSql(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function getSql(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

test('Simulacro de Recuperación ante Desastres (Disaster Recovery & Backup Restoration Drill)', async () => {
  // 1. Wait for fresh database initialization & seeding
  for (let i = 0; i < 50; i++) {
    const pRow = await getSql(db, 'SELECT COUNT(*) as count FROM patients').catch(() => null);
    const nRow = await getSql(db, 'SELECT COUNT(*) as count FROM notas_evolucion').catch(() => null);
    if (pRow && pRow.count >= 1 && nRow !== null) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  // 2. Insert clinical scenario data
  const createdAt = '2026-11-13T01:00:00.000Z';
  const notePayload = {
    patient_id: 1,
    doctor_id: 1,
    doctor_nombre: 'Dra. Rebeca Aguilar Morales',
    doctor_cedula: 'CED-ODONT-789123',
    location_id: 1,
    fecha: '2026-11-13',
    motivo_atencion: 'Control postoperatorio',
    exploracion_clinica: 'Oclusión estable, encía marginal sana sin inflamación.',
    diagnostico: 'Evolución satisfactoria',
    nota: 'Control postoperatorio de resina en pieza 36. Cita semestral preventiva.',
    plan_tratamiento: 'Profilaxis y revisión semestral',
    signos_vitales: 'PA 118/76 FC 72',
    created_at: createdAt,
  };

  const noteHash = computeNoteIntegrityHash(notePayload);

  const noteInsert = await runSql(
    db,
    `
    INSERT INTO notas_evolucion (
      patient_id, doctor_id, doctor_nombre, doctor_cedula, location_id, fecha,
      motivo_atencion, exploracion_clinica, diagnostico, nota, plan_tratamiento,
      signos_vitales, hash_integridad, sellada, sellada_en, estatus, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      notePayload.patient_id,
      notePayload.doctor_id,
      notePayload.doctor_nombre,
      notePayload.doctor_cedula,
      notePayload.location_id,
      notePayload.fecha,
      notePayload.motivo_atencion,
      notePayload.exploracion_clinica,
      notePayload.diagnostico,
      notePayload.nota,
      notePayload.plan_tratamiento,
      notePayload.signos_vitales,
      noteHash,
      1,
      '2026-11-13T01:05:00.000Z',
      'FIRMADA',
      createdAt,
    ]
  );
  const createdNoteId = noteInsert.lastID;

  // 2.2 Soft-canceled prescription
  const recetaInsert = await runSql(
    db,
    `
    INSERT INTO recetas (
      patient_id, folio, fecha, doctor, cedula, diagnostico, medicamentos_json,
      estatus, motivo_anulacion, anulada_por, anulada_en
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      1,
      'REC-DR-TEST-001',
      '2026-11-13',
      'Dra. Rebeca Aguilar Morales',
      'CED-ODONT-789123',
      'Pulpitis reversible tratada',
      JSON.stringify([{ nombre: 'Ibuprofeno 400mg', indicacion: 'Cada 8 horas por 3 días' }]),
      'ANULADA',
      'Error en dosis: paciente refiere antecedente de gastritis leve',
      'Dra. Rebeca Aguilar Morales',
      '2026-11-13T01:05:00Z',
    ]
  );
  const createdRecetaId = recetaInsert.lastID;

  // 2.3 Multiple audit chain entries to test cryptographic continuity
  await logAudit(db, { user_id: 1, username: 'raguilar', rol: 'admin' }, {
    accion: 'NOTA_FIRMADA',
    recurso: 'nota_evolucion',
    recurso_id: createdNoteId,
    patient_id: 1,
    detalles: { hash: noteHash },
  });

  await logAudit(db, { user_id: 2, username: 'dra.rebeca', rol: 'medico' }, {
    accion: 'RECETA_ANULADA',
    recurso: 'receta',
    recurso_id: createdRecetaId,
    patient_id: 1,
    detalles: { motivo: 'Error en dosis' },
  });

  // Verify chain prior to disaster
  const initialAuditStatus = await verifyAuditChain(db);
  assert.equal(initialAuditStatus.valid, true, 'Audit chain should be valid before backup');
  assert.ok(initialAuditStatus.totalEntries >= 2, 'Audit chain should have at least 2 entries');

  // 3. Generate atomic verified backup via VACUUM INTO
  const backupMeta = await createSqliteBackup(db, 'simulacro_dr');
  assert.ok(backupMeta.filename.endsWith('.sqlite'), 'Backup file should have .sqlite extension');
  assert.ok(backupMeta.size_bytes > 0, 'Backup size should be greater than zero');
  assert.ok(backupMeta.sha256, 'Backup should have SHA-256 checksum');

  const backupFullPath = path.join(backupsDir, backupMeta.filename);
  assert.ok(fs.existsSync(backupFullPath), 'Backup file must exist on disk');

  // 4. Validate backup integrity BEFORE disaster
  const preValidation = await validateBackupFile(backupFullPath);
  assert.equal(preValidation.valid, true, 'Backup validation must succeed');
  assert.equal(preValidation.integrityCheck, 'ok', 'PRAGMA integrity_check must be ok');
  assert.equal(preValidation.sha256, backupMeta.sha256, 'SHA-256 must match backup metadata');
  assert.equal(preValidation.auditChain.valid, true, 'Audit chain in backup must be fully valid');
  assert.equal(preValidation.counts.patients >= 1, true, 'Patients must be present in backup');

  // 5. SIMULATE CATASTROPHIC DISASTER ON PRIMARY DATABASE
  // Close the active database connection
  await new Promise((resolve) => db.close(resolve));

  // Overwrite the live database with completely corrupted random bytes
  const corruptPayload = Buffer.from(
    'FATAL DISK CORRUPTION DISASTER SIMULATION - ' + 'X'.repeat(4096),
    'utf8'
  );
  fs.writeFileSync(testDbPath, corruptPayload);

  // Attempting to read the corrupted database directly must fail integrity check
  await assert.rejects(async () => {
    const brokenDb = new sqlite3.Database(testDbPath, sqlite3.OPEN_READONLY);
    try {
      await getSql(brokenDb, 'PRAGMA integrity_check');
    } finally {
      await new Promise((r) => brokenDb.close(r));
    }
  }, 'Opening corrupted database must throw an error');

  // 6. EXECUTE DISASTER RECOVERY RESTORATION
  const recoveryReport = await restoreBackupToDatabase(backupFullPath, {
    targetDbPath: testDbPath,
    keepPreRestoreCopy: true,
  });

  assert.equal(recoveryReport.success, true, 'Restoration must report success');
  assert.equal(recoveryReport.backupSha256, backupMeta.sha256, 'Restored from exact verified backup');
  assert.ok(fs.existsSync(recoveryReport.preRestoreSafetyBackup), 'Pre-restore safety copy must be kept');

  // 7. VERIFY 100% RECOVERY OF RECONSTRUCTED CLINICAL DATABASE
  const recoveredDb = new sqlite3.Database(testDbPath, sqlite3.OPEN_READONLY);
  try {
    // 7.1 SQLite PRAGMA integrity check
    const checkRow = await getSql(recoveredDb, 'PRAGMA integrity_check');
    assert.equal(checkRow.integrity_check, 'ok', 'Recovered DB must pass integrity_check with ok');

    // 7.2 Patient record intact
    const pat1 = await getSql(recoveredDb, 'SELECT * FROM patients WHERE id = 1');
    assert.ok(pat1, 'Patient 1 must be recovered');
    assert.ok(pat1.expediente, 'Patient expediente must be recovered');
    assert.equal(pat1.id, 1, 'Patient ID must match');

    // 7.3 Signed clinical evolution note intact with verified hash
    const recNote = await getSql(recoveredDb, 'SELECT * FROM notas_evolucion WHERE id = ?', [createdNoteId]);
    assert.ok(recNote, 'Signed note must be recovered');
    assert.equal(recNote.hash_integridad, noteHash, 'Note integrity hash must match exactly');
    assert.equal(recNote.estatus, 'FIRMADA', 'Note status must be FIRMADA');
    assert.equal(recNote.doctor_nombre, 'Dra. Rebeca Aguilar Morales');

    // 7.4 Anulada prescription intact with clinical justification
    const recPrescription = await getSql(recoveredDb, 'SELECT * FROM recetas WHERE id = ?', [createdRecetaId]);
    assert.ok(recPrescription, 'Prescription must be recovered');
    assert.equal(recPrescription.estatus, 'ANULADA', 'Prescription must be ANULADA');
    assert.ok(recPrescription.motivo_anulacion.includes('gastritis'), 'Cancellation reason must match');

    // 7.5 NOM-024 Cryptographic Audit Chain continuity verified
    const postAuditCheck = await verifyAuditChain(recoveredDb);
    assert.equal(postAuditCheck.valid, true, 'Restored audit chain must be 100% cryptographically continuous');
    assert.equal(postAuditCheck.brokenAtId, null, 'Restored audit chain must have no broken links');
    assert.equal(postAuditCheck.totalEntries, initialAuditStatus.totalEntries, 'All audit logs must be restored');
  } finally {
    await new Promise((r) => recoveredDb.close(r));
    // Clean up temporary drill directory
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
