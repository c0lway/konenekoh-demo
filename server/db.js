import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { hashPassword, isPasswordHashed } from './security.js';
import { computeNoteIntegrityHash } from './compliance.js';
import { CIE10_ODONTOLOGICO_SEED } from './seeds/cie10OdontologicoSeed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const dbPath = process.env.KONENEKOH_DB_PATH
  ? path.resolve(process.env.KONENEKOH_DB_PATH)
  : path.resolve(__dirname, 'konenekoh.db');

const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to SQLite database:', err.message);
  } else {
    console.log('Connected to SQLite database at', dbPath);
  }
});

export function initDatabase() {
  db.serialize(() => {
    db.run('PRAGMA journal_mode = WAL;', () => {});
    db.run('PRAGMA busy_timeout = 5000;', () => {});
    db.run('PRAGMA foreign_keys = ON;', () => {});

    // 0. Ubicaciones / Sedes Clínicas (Multi-Sucursal)
    db.run(`
      CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT NOT NULL,
        codigo TEXT UNIQUE NOT NULL,
        direccion TEXT,
        telefono TEXT,
        color TEXT DEFAULT '#06b6d4',
        activo INTEGER DEFAULT 1,
        horarios TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`ALTER TABLE locations ADD COLUMN horarios TEXT`, () => {});

    // 1. Pacientes
    db.run(`
      CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        expediente TEXT UNIQUE NOT NULL,
        nombre TEXT NOT NULL,
        foto TEXT,
        fecha_nacimiento TEXT,
        lugar_nacimiento TEXT,
        calle TEXT,
        num_exterior TEXT,
        num_interior TEXT,
        colonia TEXT,
        municipio TEXT,
        estado TEXT,
        cp TEXT,
        telefono TEXT,
        celular TEXT,
        email TEXT,
        rfc TEXT,
        activo INTEGER DEFAULT 1,
        padre_tutor TEXT,
        location_id INTEGER DEFAULT 1,
        doctor_id INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (location_id) REFERENCES locations(id)
      )
    `);

    // Safe column additions for patients
    db.run(`ALTER TABLE patients ADD COLUMN location_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN doctor_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN aviso_privacidad_aceptado INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN aviso_privacidad_fecha TEXT`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN genero TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN peso TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN talla TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN somatometria_fecha TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE patients ADD COLUMN rfc_activo INTEGER DEFAULT 0`, () => {});

    // 2. Antecedentes
    db.run(`
      CREATE TABLE IF NOT EXISTS antecedentes (
        patient_id INTEGER PRIMARY KEY,
        generales TEXT,
        andrologicos TEXT,
        perinatales TEXT,
        signos_vitales TEXT,
        patologicos TEXT,
        heredo_familiares TEXT,
        no_patologicos TEXT,
        gineco_obstetricos TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);

    // 3. Catálogo de Tratamientos
    db.run(`
      CREATE TABLE IF NOT EXISTS catalogo_tratamientos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT UNIQUE,
        nombre TEXT NOT NULL,
        categoria TEXT,
        precio REAL NOT NULL,
        color_sugerido TEXT
      )
    `);

    // 4. Catálogo de Productos
    db.run(`
      CREATE TABLE IF NOT EXISTS catalogo_productos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT UNIQUE,
        nombre TEXT NOT NULL,
        marca TEXT,
        cantidad INTEGER DEFAULT 0,
        stock_minimo INTEGER DEFAULT 5,
        categoria TEXT DEFAULT 'Higiene Dental',
        proveedor TEXT,
        ubicacion TEXT,
        location_id INTEGER DEFAULT 1,
        lote TEXT,
        caducidad TEXT,
        costo REAL DEFAULT 0,
        utilidad REAL DEFAULT 0,
        precio REAL DEFAULT 0,
        iva REAL DEFAULT 0,
        precio_sin_iva REAL DEFAULT 0,
        precio_con_iva REAL DEFAULT 0
      )
    `);

    // Safe column additions for catalogo_productos
    const prodCols = ['stock_minimo INTEGER DEFAULT 5', 'categoria TEXT DEFAULT "Higiene Dental"', 'proveedor TEXT', 'ubicacion TEXT', 'location_id INTEGER DEFAULT 1', 'lote TEXT', 'caducidad TEXT'];
    prodCols.forEach(col => {
      db.run(`ALTER TABLE catalogo_productos ADD COLUMN ${col}`, () => {});
    });

    // 5. Movimientos de Inventario
    db.run(`
      CREATE TABLE IF NOT EXISTS movimientos_inventario (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        producto_id INTEGER NOT NULL,
        tipo TEXT NOT NULL,
        cantidad INTEGER NOT NULL,
        motivo TEXT NOT NULL,
        usuario TEXT DEFAULT 'raguilar',
        location_id INTEGER DEFAULT 1,
        destino_location_id INTEGER,
        fecha TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (producto_id) REFERENCES catalogo_productos(id) ON DELETE CASCADE
      )
    `);

    // Safe column additions for movimientos_inventario
    db.run(`ALTER TABLE movimientos_inventario ADD COLUMN location_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE movimientos_inventario ADD COLUMN destino_location_id INTEGER`, () => {});

    // 5b. Stock de Productos por Ubicación / Sede (Multi-Sucursal)
    db.run(`
      CREATE TABLE IF NOT EXISTS inventario_sedes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        producto_id INTEGER NOT NULL,
        location_id INTEGER NOT NULL,
        cantidad INTEGER DEFAULT 0,
        stock_minimo INTEGER DEFAULT 5,
        pasillo_gaveta TEXT,
        FOREIGN KEY (producto_id) REFERENCES catalogo_productos(id) ON DELETE CASCADE,
        FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE,
        UNIQUE(producto_id, location_id)
      )
    `);

    // 6. Presupuestos
    db.run(`
      CREATE TABLE IF NOT EXISTS presupuestos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        folio TEXT UNIQUE NOT NULL,
        fecha TEXT NOT NULL,
        titulo TEXT,
        observaciones TEXT,
        total REAL DEFAULT 0,
        descuento REAL DEFAULT 0,
        estado TEXT DEFAULT 'Presupuestado',
        tipo_denticion TEXT DEFAULT 'mixto',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);

    // 7. Presupuesto Items (Tratamientos por diente/superficie)
    db.run(`
      CREATE TABLE IF NOT EXISTS presupuesto_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        presupuesto_id INTEGER NOT NULL,
        diente INTEGER,
        superficie TEXT,
        tratamiento_id INTEGER,
        descripcion TEXT NOT NULL,
        precio_unitario REAL NOT NULL,
        cantidad INTEGER DEFAULT 1,
        descuento REAL DEFAULT 0,
        total REAL NOT NULL,
        estado TEXT DEFAULT 'Pendiente',
        color TEXT,
        FOREIGN KEY (presupuesto_id) REFERENCES presupuestos(id) ON DELETE CASCADE
      )
    `);

    // 8. Odontograma Records
    db.run(`
      CREATE TABLE IF NOT EXISTS odontogramas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        presupuesto_id INTEGER NOT NULL,
        patient_id INTEGER NOT NULL,
        tipo_denticion TEXT DEFAULT 'mixto',
        dientes_json TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (presupuesto_id) REFERENCES presupuestos(id) ON DELETE CASCADE,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);

    // 9. Pagos
    db.run(`
      CREATE TABLE IF NOT EXISTS pagos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        presupuesto_id INTEGER,
        folio_pago TEXT,
        fecha TEXT NOT NULL,
        monto REAL NOT NULL,
        tipo_pago TEXT NOT NULL,
        notas TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);

    // 10. Consultas / Citas & Agenda
    db.run(`
      CREATE TABLE IF NOT EXISTS consultas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        fecha TEXT NOT NULL,
        hora_inicio TEXT DEFAULT '09:00',
        hora_fin TEXT DEFAULT '10:00',
        duracion_minutos INTEGER DEFAULT 45,
        motivo TEXT,
        diagnostico TEXT,
        tratamiento_realizado TEXT,
        doctor TEXT DEFAULT 'Dra. Rebeca Aguilar',
        sillon TEXT DEFAULT 'Sillón 1 (Pediatría)',
        estado TEXT DEFAULT 'Programada',
        location_id INTEGER DEFAULT 1,
        notas TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
        FOREIGN KEY (location_id) REFERENCES locations(id)
      )
    `);

    // Safe column additions for consultas
    const consultaCols = [
      'hora_inicio TEXT DEFAULT "09:00"',
      'hora_fin TEXT DEFAULT "10:00"',
      'duracion_minutos INTEGER DEFAULT 45',
      'doctor TEXT DEFAULT "Dra. Rebeca Aguilar"',
      'sillon TEXT DEFAULT "Sillón 1 (Pediatría)"',
      'estado TEXT DEFAULT "Programada"',
      'location_id INTEGER DEFAULT 1',
      'notas TEXT'
    ];
    consultaCols.forEach(col => {
      db.run(`ALTER TABLE consultas ADD COLUMN ${col}`, () => {});
    });

    // 11. Consentimientos Informados
    db.run(`
      CREATE TABLE IF NOT EXISTS consentimientos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        folio TEXT NOT NULL,
        fecha TEXT NOT NULL,
        categoria TEXT NOT NULL,
        detalles TEXT,
        firmado INTEGER DEFAULT 0,
        archivo_url TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);
    db.run(`ALTER TABLE consentimientos ADD COLUMN archivo_url TEXT`, () => {});

    // 12. Configuración y Personalización de la Clínica
    db.run(`
      CREATE TABLE IF NOT EXISTS clinica_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        nombre_comercial TEXT NOT NULL DEFAULT 'KoneneKoh SmileMaker',
        eslogan TEXT DEFAULT 'Dental Suite · Gestión Odontológica',
        logotipo_url TEXT,
        direccion TEXT DEFAULT 'Av. Candiles 512, Col. Candiles, Corregidora, Qro. C.P. 76903',
        telefono TEXT DEFAULT '55 6969 3576',
        whatsapp TEXT DEFAULT '55 6969 3576',
        email TEXT DEFAULT 'coldway@hotmail.com',
        sitio_web TEXT DEFAULT 'www.konenekoh.com',
        rfc TEXT DEFAULT 'KSM190520ABC',
        responsable_sanitario TEXT DEFAULT 'Dra. Rebeca Aguilar Ramos',
        cedula_profesional TEXT DEFAULT 'Céd. Prof. 8472910 UNAM',
        registro_ssa TEXT DEFAULT 'Reg. S.S.A. 20-045-QRO',
        nota_pie_presupuesto TEXT DEFAULT 'Este presupuesto tiene una vigencia de 30 días a partir de su emisión. Los costos y procedimientos pueden actualizarse según la evolución clínica del paciente.',
        nota_pie_receta TEXT DEFAULT 'En caso de reacción alérgica o efecto adverso, suspenda el medicamento y comuníquese inmediatamente al consultorio.',
        whatsapp_tpl_saludo TEXT DEFAULT 'Hola {paciente}, le saludamos de {clinica}.',
        whatsapp_tpl_cita_recordatorio TEXT DEFAULT 'Hola {paciente}, le recordamos su cita hoy en {clinica} a las {hora} hrs con {doctor}.',
        whatsapp_tpl_cita_confirmacion TEXT DEFAULT 'Hola {paciente}, le confirmamos su cita en {clinica} el {fecha} a las {hora} hrs con {doctor}.',
        whatsapp_tpl_presupuesto TEXT DEFAULT 'Hola {paciente}, le compartimos su presupuesto {folio} de {clinica} por un total de \${total} MXN.',
        color_primario TEXT DEFAULT '#0D9488',
        color_secundario TEXT DEFAULT '#0F3D4C',
        google_calendar_sync_enabled INTEGER DEFAULT 1,
        google_calendar_default_reminder INTEGER DEFAULT 30,
        google_calendar_default_duration INTEGER DEFAULT 45,
        calendar_feed_token TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`ALTER TABLE clinica_config ADD COLUMN google_calendar_sync_enabled INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN google_calendar_default_reminder INTEGER DEFAULT 30`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN google_calendar_default_duration INTEGER DEFAULT 45`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN calendar_feed_token TEXT`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN whatsapp_tpl_saludo TEXT DEFAULT 'Hola {paciente}, le saludamos de {clinica}.'`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN whatsapp_tpl_cita_recordatorio TEXT DEFAULT 'Hola {paciente}, le recordamos su cita hoy en {clinica} a las {hora} hrs con {doctor}.'`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN whatsapp_tpl_cita_confirmacion TEXT DEFAULT 'Hola {paciente}, le confirmamos su cita en {clinica} el {fecha} a las {hora} hrs con {doctor}.'`, () => {});
    db.run(`ALTER TABLE clinica_config ADD COLUMN whatsapp_tpl_presupuesto TEXT DEFAULT 'Hola {paciente}, le compartimos su presupuesto {folio} de {clinica} por un total de \${total} MXN.'`, () => {});

    // Seed default clinic config (and ensure calendar_feed_token exists)
    db.get('SELECT id, calendar_feed_token FROM clinica_config WHERE id = 1', (err, row) => {
      if (err) return;
      const initialFeedToken = `kkcal_${crypto.randomBytes(24).toString('hex')}`;
      if (!row) {
        db.run(
          `
          INSERT INTO clinica_config (
            id, nombre_comercial, eslogan, logotipo_url, direccion, telefono, whatsapp, email,
            sitio_web, rfc, responsable_sanitario, cedula_profesional, registro_ssa,
            nota_pie_presupuesto, nota_pie_receta, calendar_feed_token
          )
          VALUES (
            1,
            'KoneneKoh SmileMaker',
            'Dental Suite · Gestión Odontológica',
            '',
            'Av. Candiles 512, Col. Candiles, Corregidora, Qro. C.P. 76903',
            '55 6969 3576',
            '55 6969 3576',
            'coldway@hotmail.com',
            'www.konenekoh.com',
            'KSM190520ABC',
            'Dra. Rebeca Aguilar Ramos',
            'Céd. Prof. 8472910 UNAM',
            'Reg. S.S.A. 20-045-QRO',
            'Este presupuesto tiene una vigencia de 30 días a partir de su emisión. Los costos y procedimientos pueden actualizarse según la evolución clínica del paciente.',
            'En caso de reacción alérgica o efecto adverso, suspenda el medicamento y comuníquese inmediatamente al consultorio.',
            ?
          )
        `,
          [initialFeedToken],
          () => {}
        );
      } else if (!row.calendar_feed_token) {
        db.run('UPDATE clinica_config SET calendar_feed_token = ? WHERE id = 1', [initialFeedToken], () => {});
      }
    });

    // 13. Recetas Médicas / Odontológicas (con soporte de anulación lógica NOM-004)
    db.run(`
      CREATE TABLE IF NOT EXISTS recetas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        folio TEXT UNIQUE NOT NULL,
        fecha TEXT NOT NULL,
        doctor TEXT DEFAULT 'Dra. Rebeca Aguilar Ramos',
        cedula TEXT DEFAULT 'Céd. Prof. 8472910 UNAM',
        diagnostico TEXT,
        peso TEXT,
        talla TEXT,
        temperatura TEXT,
        alergias TEXT,
        medicamentos_json TEXT NOT NULL DEFAULT '[]',
        indicaciones_generales TEXT,
        location_id INTEGER DEFAULT 1,
        estatus TEXT DEFAULT 'ACTIVA',
        motivo_anulacion TEXT,
        anulada_por TEXT,
        anulada_en TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
        FOREIGN KEY (location_id) REFERENCES locations(id)
      )
    `);
    db.run(`ALTER TABLE recetas ADD COLUMN estatus TEXT DEFAULT 'ACTIVA'`, () => {});
    db.run(`ALTER TABLE recetas ADD COLUMN motivo_anulacion TEXT`, () => {});
    db.run(`ALTER TABLE recetas ADD COLUMN anulada_por TEXT`, () => {});
    db.run(`ALTER TABLE recetas ADD COLUMN anulada_en TEXT`, () => {});

    // 17. Control de Migraciones Versionadas (Fase 2)
    db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 18. Notas de Evolución Clínica (NOM-004 / NOM-024: Ventana de edición 24h + Sellado SHA-256)
    db.run(`
      CREATE TABLE IF NOT EXISTS notas_evolucion (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        doctor_id INTEGER,
        doctor_nombre TEXT NOT NULL,
        doctor_cedula TEXT,
        location_id INTEGER DEFAULT 1,
        fecha TEXT NOT NULL,
        motivo_atencion TEXT,
        exploracion_clinica TEXT,
        diagnostico TEXT,
        nota TEXT NOT NULL,
        plan_tratamiento TEXT,
        signos_vitales TEXT,
        presupuesto_id INTEGER,
        adjuntos_json TEXT DEFAULT '[]',
        estatus TEXT DEFAULT 'ACTIVA',
        sellada INTEGER DEFAULT 0,
        sellada_en TEXT,
        hash_integridad TEXT,
        motivo_anulacion TEXT,
        anulada_por TEXT,
        anulada_en TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_notas_patient ON notas_evolucion(patient_id, id DESC)`, () => {});

    // 19. Bitácora de Auditoría Inmutable (Hash Chain NOM-024)
    db.run(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        username TEXT,
        rol TEXT,
        accion TEXT NOT NULL,
        recurso TEXT NOT NULL,
        recurso_id TEXT,
        patient_id INTEGER,
        ip_address TEXT,
        user_agent TEXT,
        detalles TEXT,
        prev_hash TEXT,
        entry_hash TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(id DESC)`, () => {});
    db.run(`CREATE INDEX IF NOT EXISTS idx_audit_patient ON audit_logs(patient_id)`, () => {});

    // 20. Archivos Clínicos Privados (Fotos de paciente, radiografías, membretes)
    db.run(`
      CREATE TABLE IF NOT EXISTS clinical_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stored_name TEXT UNIQUE NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        categoria TEXT DEFAULT 'general',
        patient_id INTEGER,
        uploaded_by INTEGER,
        uploaded_by_username TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const appliedMigrations = [
      [1, 'v1_base_schema'],
      [2, 'v2_notas_evolucion_clinica'],
      [3, 'v3_audit_logs_and_soft_cancel'],
      [4, 'v4_clinical_files_and_foreign_keys'],
      [5, 'v5_calendar_feed_token_and_integrations'],
      [6, 'v6_cie10_diagnosticos'],
    ];

    // 24. Catálogo Oficial CIE-10 Odontológico (SIRES / NOM-024 / DGIS México)
    db.run(`
      CREATE TABLE IF NOT EXISTS catalogo_cie10 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT UNIQUE NOT NULL,
        descripcion TEXT NOT NULL,
        categoria TEXT NOT NULL,
        sexo_aplicable TEXT NOT NULL DEFAULT 'AMBOS',
        edad_minima INTEGER NOT NULL DEFAULT 0,
        edad_maxima INTEGER NOT NULL DEFAULT 120,
        edad_minima_meses INTEGER NOT NULL DEFAULT 0,
        activo INTEGER NOT NULL DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`ALTER TABLE catalogo_cie10 ADD COLUMN edad_minima_meses INTEGER NOT NULL DEFAULT 0`, () => {});
    db.run(`CREATE INDEX IF NOT EXISTS idx_cie10_codigo_cat ON catalogo_cie10(codigo, categoria)`, () => {});

    // 25. Diagnósticos CIE-10 del Paciente (NOM-004 / NOM-013 / NOM-024)
    db.run(`
      CREATE TABLE IF NOT EXISTS paciente_diagnosticos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        paciente_id INTEGER NOT NULL,
        catalogo_cie10_id INTEGER NOT NULL,
        organo_dentario_fdi TEXT DEFAULT NULL,
        notas_clinicas TEXT NOT NULL,
        tipo_diagnostico TEXT NOT NULL DEFAULT 'Presuntivo',
        fecha_registro TEXT NOT NULL,
        odontologo_id INTEGER,
        odontologo_nombre TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (paciente_id) REFERENCES patients(id) ON DELETE CASCADE,
        FOREIGN KEY (catalogo_cie10_id) REFERENCES catalogo_cie10(id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_pac_diag_paciente ON paciente_diagnosticos(paciente_id, fecha_registro DESC, id DESC)`, () => {});

    // 22. Registro de Idempotencia de Webhooks Stripe / Mercado Pago
    db.run(`
      CREATE TABLE IF NOT EXISTS webhook_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL,
        event_id TEXT UNIQUE NOT NULL,
        event_type TEXT,
        payload_summary TEXT,
        processed_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 23. Bitácora de Correos Transaccionales Enviados (Resend / Relay / Outbox)
    db.run(`
      CREATE TABLE IF NOT EXISTS email_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER,
        doc_type TEXT NOT NULL,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        provider_id TEXT,
        error_message TEXT,
        sent_by TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    appliedMigrations.forEach(([version, name]) => {
      db.run('INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)', [version, name], () => {});
    });

    // 14. Licencias del Sistema & Control de Suscripciones
    db.run(`
      CREATE TABLE IF NOT EXISTS licencia_sistema (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        token_activo TEXT NOT NULL,
        codigo_licencia TEXT NOT NULL,
        titular TEXT NOT NULL,
        email TEXT,
        tipo TEXT DEFAULT 'ANUAL',
        fecha_emision TEXT NOT NULL,
        fecha_expiracion TEXT NOT NULL,
        pasarela_pago TEXT DEFAULT 'Stripe / Mercado Pago',
        auto_renovacion INTEGER DEFAULT 1,
        subscription_id TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Helper for seeding initial sample sealed note & sample receta once patients exist
    function seedSampleRecetaAndNota() {
      db.get('SELECT id FROM patients ORDER BY id ASC LIMIT 1', (errPat, firstPatient) => {
        if (errPat || !firstPatient) return;

        db.get('SELECT COUNT(*) as count FROM recetas', (err, row) => {
          if (!err && row && row.count === 0) {
            const sampleMeds = JSON.stringify([
              {
                nombre: 'Amoxicilina suspensión 250mg/5ml',
                dosis: '5 ml cada 8 horas',
                duracion: '7 días',
                indicacion: 'Tomar después de los alimentos. Completar esquema de 7 días.'
              },
              {
                nombre: 'Ibuprofeno jarabe 100mg/5ml',
                dosis: '5 ml cada 8 horas por razón necesaria',
                duracion: '3 días',
                indicacion: 'En caso de dolor o molestia dental.'
              }
            ]);
            db.run(`
              INSERT INTO recetas (
                patient_id, folio, fecha, doctor, cedula, diagnostico, peso, talla, temperatura, alergias, medicamentos_json, indicaciones_generales, location_id
              ) VALUES (
                ?, 'REC-2026-001', date('now', 'localtime'), 'Dra. Rebeca Aguilar Ramos', 'Céd. Prof. 8472910 UNAM',
                'Pulpitis reversible posterior a pulpotomía pieza 54', '19.5 kg', '112 cm', '36.6 °C', 'Negadas',
                ?, 'Mantener higiene bucal suave en la zona tratada. Dieta blanda las primeras 24 horas y evitar alimentos calientes.', 1
              )
            `, [firstPatient.id, sampleMeds], (errRec) => {
              if (errRec) console.error('Error seeding sample receta:', errRec);
            });
          }
        });

        db.get('SELECT COUNT(*) as count FROM notas_evolucion', (errNota, rowNota) => {
          if (!errNota && rowNota && rowNota.count === 0) {
            const createdBackdated = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
            const fechaStr = createdBackdated.split('T')[0];
            const sampleNote = {
              patient_id: firstPatient.id,
              doctor_id: 1,
              doctor_nombre: 'Dra. Rebeca Aguilar Ramos',
              doctor_cedula: 'CED. PROF. 8745192 · ESP. 491028',
              location_id: 1,
              fecha: fechaStr,
              motivo_atencion: 'Revisión inicial y profilaxis pediátrica',
              exploracion_clinica: 'Mucosas rosadas e hidratadas. Se observan surcos profundos en piezas 55 y 65 y lesión cariosa oclusal en pieza 54.',
              diagnostico: 'Caries dentinaria superficial en pieza 54',
              nota: 'Se realiza profilaxis dental con pasta fluorada y aislamiento relativo. Paciente cooperador durante toda la sesión. Se explican técnicas de cepillado supervisado al tutor.',
              plan_tratamiento: 'Colocación de resina oclusal en pieza 54 y selladores preventivos en molares temporales.',
              signos_vitales: 'TA: 100/65 · FC: 84 lpm · Temp: 36.5 °C · Peso: 21 kg',
              created_at: createdBackdated,
            };
            const integrityHash = computeNoteIntegrityHash(sampleNote);
            db.run(`
              INSERT INTO notas_evolucion (
                patient_id, doctor_id, doctor_nombre, doctor_cedula, location_id, fecha,
                motivo_atencion, exploracion_clinica, diagnostico, nota, plan_tratamiento,
                signos_vitales, estatus, sellada, sellada_en, hash_integridad, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVA', 1, ?, ?, ?, ?)
            `, [
              sampleNote.patient_id, sampleNote.doctor_id, sampleNote.doctor_nombre, sampleNote.doctor_cedula,
              sampleNote.location_id, sampleNote.fecha, sampleNote.motivo_atencion, sampleNote.exploracion_clinica,
              sampleNote.diagnostico, sampleNote.nota, sampleNote.plan_tratamiento, sampleNote.signos_vitales,
              createdBackdated, integrityHash, createdBackdated, createdBackdated
            ], () => {});
          }
        });

        // Asegurar que exista el "Paciente de Prueba (Guía Médica)" para referencia clínica
        ensureGuidePatientSeeded();
      });
    }

    // Seed default license if empty
    db.get('SELECT COUNT(*) as count FROM licencia_sistema', (err, row) => {
      if (!err && row && row.count === 0) {
        const secret = process.env.KONENEKOH_LICENSE_SECRET || 'kk-secret-license-signature-master-key-2026-smile-maker';
        const expDate = new Date();
        expDate.setDate(expDate.getDate() + 365);
        const expStr = expDate.toISOString().split('T')[0];
        const emisionStr = new Date().toISOString().split('T')[0];

        const payload = {
          titular: 'KoneneKoh Smile Maker',
          email: 'coldway@hotmail.com',
          tipo: 'ANUAL',
          fecha_emision: emisionStr,
          fecha_expiracion: expStr,
          codigo: 'KK-2026-PRO-9841',
          sucursales_max: 5,
          actualizaciones_hasta: expStr,
          createdAt: Date.now()
        };

        const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const signature = crypto.createHmac('sha256', secret).update(payloadB64).digest('hex');
        const token = `KK.${payloadB64}.${signature}`;

        db.run(`
          INSERT INTO licencia_sistema (
            id, token_activo, codigo_licencia, titular, email, tipo, fecha_emision, fecha_expiracion, pasarela_pago, auto_renovacion, subscription_id
          ) VALUES (
            1, ?, 'KK-2026-PRO-9841', 'KoneneKoh Smile Maker', 'coldway@hotmail.com', 'ANUAL', ?, ?, 'Stripe / Mercado Pago', 1, 'sub_sim_initial_pro'
          )
        `, [token, emisionStr, expStr], (errLic) => {
          if (errLic) console.error('Error seeding initial license:', errLic);
          else console.log('Initial license KK-2026-PRO-9841 seeded successfully');
        });
      }
    });

    // Seed default location first, then doctors, clinical products, and ONLY the Guide Patient in FK order
    const ensureDemoSeeded = () => {
      seedDoctorsIfEmpty();
      db.get('SELECT COUNT(*) as count FROM patients', (errP, rowP) => {
        if (!errP && rowP && rowP.count === 0) {
          seedClinicalProducts(seedInventarioSedes);
          ensureGuidePatientSeeded(seedSampleRecetaAndNota);
        } else {
          seedInventarioSedes();
          ensureGuidePatientSeeded(seedSampleRecetaAndNota);
        }
      });
    };

    db.get('SELECT COUNT(*) as count FROM locations', (err, row) => {
      if (!err && row && row.count === 0) {
        seedLocations(ensureDemoSeeded);
      } else {
        ensureDemoSeeded();
      }
    });

    // 15. Catálogo de Médicos & Especialistas (Multi-Doctor, Control de Sillones & Membrete por Sucursal)
    db.run(`
      CREATE TABLE IF NOT EXISTS doctors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT NOT NULL,
        especialidad TEXT NOT NULL,
        cedula TEXT,
        registro_ssa TEXT,
        telefono TEXT,
        whatsapp TEXT,
        email TEXT,
        sillon TEXT DEFAULT 'Sillón 1 (Pediatría)',
        location_id INTEGER DEFAULT 1,
        tarifa TEXT DEFAULT '$600 - $1,200',
        horario TEXT DEFAULT 'Lunes a Sábado · 09:00 - 18:00',
        foto TEXT,
        membrete_titulo TEXT,
        membrete_eslogan TEXT,
        membrete_color TEXT,
        membrete_logo TEXT,
        membrete_direccion TEXT,
        membrete_nota_pie TEXT,
        activo INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (location_id) REFERENCES locations(id)
      )
    `);

    // Safe column additions for doctors letterhead customization
    const doctorLetterheadCols = [
      'registro_ssa TEXT',
      'membrete_titulo TEXT',
      'membrete_eslogan TEXT',
      'membrete_color TEXT',
      'membrete_logo TEXT',
      'membrete_direccion TEXT',
      'membrete_nota_pie TEXT',
    ];
    doctorLetterheadCols.forEach(col => {
      db.run(`ALTER TABLE doctors ADD COLUMN ${col}`, () => {});
    });

    function seedDoctorsIfEmpty() {
      db.get('SELECT COUNT(*) as count FROM doctors', (err, row) => {
        if (!err && row && row.count === 0) {
          const stmt = db.prepare(`
            INSERT INTO doctors (nombre, especialidad, cedula, telefono, whatsapp, email, sillon, location_id, tarifa, horario, foto)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          stmt.run(
            'Dra. Rebeca Aguilar',
            'Odontopediatría Integral & Ortodoncia Temprana',
            'CED. PROF. 8745192 · ESP. 491028',
            '55 6969 3576',
            '5215569693576',
            'coldway@hotmail.com',
            'Sillón 1 (Pediatría)',
            1,
            '$600 - $1,200',
            'Lunes a Sábado · 09:00 - 18:00',
            'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300'
          );
          stmt.run(
            'Dr. Carlos Ramos',
            'Ortodoncia Avanzada & Alineadores Invisibles',
            'CED. PROF. 9382014 · ESP. 582103',
            '55 6969 3576',
            '5215569693576',
            'coldway@hotmail.com',
            'Sillón 2 (Ortodoncia)',
            1,
            '$700 - $1,500',
            'Lunes a Viernes · 10:00 - 19:00',
            'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=300'
          );
          stmt.run(
            'Dr. Alejandro Gómez',
            'Cirugía Maxilofacial & Endodoncia Microscópica',
            'CED. PROF. 7642190 · ESP. 631024',
            '55 6969 3576',
            '5215569693576',
            'coldway@hotmail.com',
            'Sillón Quirúrgico (Quirófano)',
            1,
            '$900 - $2,500',
            'Martes a Sábado · 09:00 - 17:00',
            'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&q=80&w=300'
          );
          stmt.run(
            'Dra. Mariana Morales',
            'Odontología Estética, Prótesis & Blanqueamiento',
            'CED. PROF. 8501239 · ESP. 710492',
            '55 6969 3576',
            '5215569693576',
            'coldway@hotmail.com',
            'Sillón 1 (Estética)',
            1,
            '$650 - $1,800',
            'Lunes a Viernes · 09:00 - 18:00',
            'https://images.unsplash.com/photo-1594824813637-402a7b69c470?auto=format&fit=crop&q=80&w=300'
          );
          stmt.finalize();
        }
      });
    }

    // 16. Usuarios & Roles del Sistema (Administrador, Recepción, Médicos)
    db.run(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT DEFAULT '1234',
        nombre TEXT NOT NULL,
        email TEXT,
        rol TEXT NOT NULL DEFAULT 'admin',
        doctor_id INTEGER,
        location_id INTEGER DEFAULT 1,
        activo INTEGER DEFAULT 1,
        es_oculto INTEGER DEFAULT 0,
        avatar TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Ensure new columns exist if table was created previously
    db.run(`ALTER TABLE usuarios ADD COLUMN password TEXT DEFAULT '1234'`, () => {});
    db.run(`ALTER TABLE usuarios ADD COLUMN doctor_id INTEGER`, () => {});
    db.run(`ALTER TABLE usuarios ADD COLUMN location_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE usuarios ADD COLUMN es_oculto INTEGER DEFAULT 0`, () => {});
    db.run(`UPDATE usuarios SET password = '1234' WHERE password IS NULL OR password = ''`, () => {});
    db.run(`UPDATE usuarios SET es_oculto = 1, doctor_id = NULL WHERE LOWER(username) = 'raguilar'`, () => {});

    // Seed default users if empty, and ensure sample doctor logins exist + migrate plaintext passwords to scrypt
    const migratePlaintextPasswords = () => {
      db.all('SELECT id, password FROM usuarios', (errUsers, users) => {
        if (errUsers || !users) return;
        users.forEach((u) => {
          const rawPass = u.password || '1234';
          if (!isPasswordHashed(rawPass)) {
            const hashed = hashPassword(rawPass);
            db.run('UPDATE usuarios SET password = ? WHERE id = ?', [hashed, u.id], () => {});
          }
        });
      });
    };

    db.get('SELECT COUNT(*) as count FROM usuarios', (err, row) => {
      const defaultHashedPass = hashPassword('Ab123456');
      if (!err && row && row.count === 0) {
        db.run(
          `
          INSERT INTO usuarios (username, password, nombre, email, rol, doctor_id, location_id, es_oculto, avatar)
          VALUES 
            ('raguilar', ?, 'Soporte Técnico KoneneKoh', 'soporte@konenekoh.com', 'admin', NULL, 1, 1, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'),
            ('administrador', ?, 'Administrador Clínica', 'admin@clinica.com', 'admin', NULL, 1, 0, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'),
            ('recepcion', ?, 'Mariana Solís', 'recepcion@konenekoh.com', 'recepcion', NULL, 1, 0, 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=200'),
            ('dra.rebeca', ?, 'Dra. Rebeca Aguilar', 'rebeca.aguilar@konenekoh.com', 'medico', 1, 1, 0, 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=200'),
            ('dr.carlos', ?, 'Dr. Carlos Ramos', 'carlos.ramos@konenekoh.com', 'medico', 2, 1, 0, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200')
          `,
          [defaultHashedPass, defaultHashedPass, defaultHashedPass, defaultHashedPass, defaultHashedPass],
          () => migratePlaintextPasswords()
        );
      } else {
        // Ensure hidden support admin & sample logins exist
        db.run(
          `
          INSERT OR IGNORE INTO usuarios (username, password, nombre, email, rol, doctor_id, location_id, es_oculto, avatar)
          VALUES 
            ('raguilar', ?, 'Soporte Técnico KoneneKoh', 'soporte@konenekoh.com', 'admin', NULL, 1, 1, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'),
            ('administrador', ?, 'Administrador Clínica', 'admin@clinica.com', 'admin', NULL, 1, 0, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'),
            ('dra.rebeca', ?, 'Dra. Rebeca Aguilar', 'rebeca.aguilar@konenekoh.com', 'medico', 1, 1, 0, 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=200'),
            ('dr.carlos', ?, 'Dr. Carlos Ramos', 'carlos.ramos@konenekoh.com', 'medico', 2, 1, 0, 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200')
          `,
          [defaultHashedPass, defaultHashedPass, defaultHashedPass, defaultHashedPass],
          () => migratePlaintextPasswords()
        );
      }
    });

    // Ensure existing demo patients are distributed among doctors if not assigned
    db.run(`UPDATE patients SET doctor_id = 1 WHERE (doctor_id IS NULL OR doctor_id = 1) AND id IN (1, 4, 6)`, () => {});
    db.run(`UPDATE patients SET doctor_id = 2 WHERE id IN (2, 3) AND (doctor_id IS NULL OR doctor_id = 1)`, () => {});
    db.run(`UPDATE patients SET doctor_id = 3 WHERE id = 5 AND (doctor_id IS NULL OR doctor_id = 1)`, () => {});

    // Seed idempotente del Catálogo CIE-10 Odontológico (114 códigos DGIS SIRES)
    const stmtCie10 = db.prepare(`
      INSERT OR IGNORE INTO catalogo_cie10 (
        codigo, descripcion, categoria, sexo_aplicable, edad_minima, edad_maxima, edad_minima_meses, activo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    CIE10_ODONTOLOGICO_SEED.forEach((item) => {
      stmtCie10.run([
        item.codigo,
        item.descripcion,
        item.categoria,
        item.sexo_aplicable || 'AMBOS',
        Number(item.edad_minima ?? 0),
        Number(item.edad_maxima ?? 120),
        Number(item.edad_minima_meses ?? 0),
        item.activo ? 1 : 0,
      ]);
    });
    stmtCie10.finalize(() => {
      // Sembrar un diagnóstico CIE-10 de ejemplo únicamente en el Paciente de Prueba si aún no tiene ninguno
      db.get("SELECT id FROM patients WHERE expediente = 'EXP-GUIA-001'", (errG, guidePat) => {
        if (errG || !guidePat) return;
        db.get('SELECT COUNT(*) as count FROM paciente_diagnosticos WHERE paciente_id = ?', [guidePat.id], (errCnt, rowCnt) => {
          if (errCnt || !rowCnt || rowCnt.count > 0) return;
          db.get("SELECT id FROM catalogo_cie10 WHERE codigo = 'K02.1' LIMIT 1", (errC, cieRow) => {
            if (errC || !cieRow) return;
            const todayStr = new Date().toISOString().split('T')[0];
            db.run(
              `
              INSERT INTO paciente_diagnosticos (
                paciente_id, catalogo_cie10_id, organo_dentario_fdi, notas_clinicas,
                tipo_diagnostico, fecha_registro, odontologo_id, odontologo_nombre
              ) VALUES (?, ?, '16', ?, 'Definitivo', ?, 1, 'Dra. Rebeca Aguilar Ramos')
              `,
              [
                guidePat.id,
                cieRow.id,
                'Ejemplo NOM-024: Lesión cariosa dentinaria en fosa oclusal de pieza 16 sin afectación pulpar aparente; respuesta vital positiva al frío.',
                todayStr,
              ],
              () => {}
            );
          });
        });
      });
    });
  });
}

function seedLocations(onDone) {
  const locs = [
    {
      nombre: 'Sede Principal',
      codigo: 'MAT',
      direccion: '',
      telefono: '',
      color: '#06b6d4'
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO locations (nombre, codigo, direccion, telefono, color)
    VALUES (?, ?, ?, ?, ?)
  `);
  locs.forEach(l => {
    stmt.run([l.nombre, l.codigo, l.direccion, l.telefono, l.color]);
  });
  stmt.finalize(() => {
    if (typeof onDone === 'function') onDone();
  });
}

function updateLocationsLinkage() {
  // Distribute demo patients across locations:
  // Corregidora (Location 1): Paola Pineda (1), Luis Gerardo (4), Amy Citlalli (6)
  db.run(`UPDATE patients SET location_id = 1 WHERE id IN (1, 4, 6) OR location_id IS NULL`);
  // Juriquilla (Location 2): Danna Valentina (3)
  db.run(`UPDATE patients SET location_id = 2 WHERE id = 3`);
  // Centro (Location 3): Brenda Andrade (2), Ethan Evia (5)
  db.run(`UPDATE patients SET location_id = 3 WHERE id IN (2, 5)`);

  // Update consultations to match patient location
  db.run(`
    UPDATE consultas SET location_id = (
      SELECT location_id FROM patients WHERE patients.id = consultas.patient_id
    ) WHERE location_id IS NULL OR location_id = 1
  `);
}

function seedInventarioSedes() {
  db.get('SELECT COUNT(*) as count FROM inventario_sedes', (err, row) => {
    if (!err && row && row.count === 0) {
      console.log('Inicializando stock de inventario por sede...');
      db.all('SELECT id FROM locations ORDER BY id ASC', (errLoc, locs) => {
        if (errLoc || !locs || locs.length === 0) return;
        db.all('SELECT id, codigo, nombre, cantidad, stock_minimo, ubicacion FROM catalogo_productos', (err2, prods) => {
          if (err2 || !prods || prods.length === 0) return;

          const insertStmt = db.prepare(`
            INSERT OR REPLACE INTO inventario_sedes (producto_id, location_id, cantidad, stock_minimo, pasillo_gaveta)
            VALUES (?, ?, ?, ?, ?)
          `);

          prods.forEach(p => {
            const min = p.stock_minimo || 5;
            const qty = p.cantidad || 10;
            locs.forEach((loc, idx) => {
              const locQty = idx === 0 ? qty : 0;
              insertStmt.run([p.id, loc.id, locQty, min, p.ubicacion || 'Vitrina 1']);
            });
          });

          insertStmt.finalize(() => {
            console.log('Stock por sede distribuido correctamente.');
            db.run(`UPDATE movimientos_inventario SET location_id = ? WHERE location_id IS NULL`, [locs[0].id]);
          });
        });
      });
    }
  });
}

function seedConsultas() {
  const today = new Date().toISOString().split('T')[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const dayAfter = new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0];

  const citas = [
    {
      patient_id: 1, // Paola Pineda
      fecha: today,
      hora_inicio: '09:00',
      hora_fin: '09:45',
      duracion_minutos: 45,
      motivo: 'Revisión Odontopediátrica y Sellador de fosetas (Dientes 55 y 65)',
      diagnostico: 'Dientes temporales con fosetas profundas sin caries activas.',
      doctor: 'Dra. Rebeca Aguilar',
      sillon: 'Sillón 1 (Pediatría)',
      location_id: 1,
      estado: 'En atención',
      notas: 'Paciente tranquila. Acompañada por su mamá.'
    },
    {
      patient_id: 2, // Brenda Andrade
      fecha: today,
      hora_inicio: '10:30',
      hora_fin: '11:15',
      duracion_minutos: 45,
      motivo: 'Ajuste de Brackets & Control de Ortodoncia',
      diagnostico: 'Maloclusión Clase I, alineación en progreso.',
      doctor: 'Dr. Carlos Ramos (Ortodoncista)',
      sillon: 'Sillón 2 (Ortodoncia)',
      location_id: 3,
      estado: 'En espera',
      notas: 'Cambio de ligaduras y arco superior 0.016.'
    },
    {
      patient_id: 3, // Danna Valentina
      fecha: today,
      hora_inicio: '12:00',
      hora_fin: '13:00',
      duracion_minutos: 60,
      motivo: 'Restauración con Resina 2 Superficies (Diente 64)',
      diagnostico: 'Lesión cariosa mesio-oclusal.',
      doctor: 'Dra. Rebeca Aguilar',
      sillon: 'Sillón 1 (Pediatría)',
      location_id: 2,
      estado: 'Programada',
      notas: 'Requiere anestesia tópica e infiltrativa suave.'
    },
    {
      patient_id: 4, // Luis Gerardo
      fecha: today,
      hora_inicio: '16:00',
      hora_fin: '16:45',
      duracion_minutos: 45,
      motivo: 'Primera Consulta y Valoración General',
      diagnostico: 'Revisión preventiva inicial de tejidos blandos y arcadas.',
      doctor: 'Dra. Rebeca Aguilar',
      sillon: 'Sillón 1 (Pediatría)',
      location_id: 1,
      estado: 'Programada',
      notas: 'Paciente nuevo.'
    },
    {
      patient_id: 5, // Ethan Evia
      fecha: tomorrow,
      hora_inicio: '10:00',
      hora_fin: '11:00',
      duracion_minutos: 60,
      motivo: 'Profilaxis Dental & Aplicación de Barniz de Flúor',
      diagnostico: 'Gingivitis marginal leve.',
      doctor: 'Dra. Rebeca Aguilar',
      sillon: 'Sillón 1 (Pediatría)',
      location_id: 3,
      estado: 'Programada',
      notas: 'Cita de seguimiento semestral.'
    },
    {
      patient_id: 6, // Amy Citlalli
      fecha: dayAfter,
      hora_inicio: '11:30',
      hora_fin: '12:15',
      duracion_minutos: 45,
      motivo: 'Revisión de mantenedor de espacio',
      diagnostico: 'Control post-extracción prematura.',
      doctor: 'Dra. Rebeca Aguilar',
      sillon: 'Sillón 2 (Ortodoncia)',
      location_id: 1,
      estado: 'Programada',
      notas: 'Revisar estabilidad de banda y ansa.'
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO consultas (patient_id, fecha, hora_inicio, hora_fin, duracion_minutos, motivo, diagnostico, doctor, sillon, location_id, estado, notas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  citas.forEach(c => {
    stmt.run([c.patient_id, c.fecha, c.hora_inicio, c.hora_fin, c.duracion_minutos, c.motivo, c.diagnostico, c.doctor, c.sillon, c.location_id || 1, c.estado, c.notas]);
  });
  stmt.finalize();
}

function seedClinicalProducts(onDone) {
  const clinical = [
    { codigo: 'MAT001', nombre: 'Resina Filtek Z350 XT A2', marca: '3M ESPE', cantidad: 3, stock_minimo: 6, categoria: 'Material Restaurador', proveedor: 'Dental Querétaro Express', ubicacion: 'Vitrina 2, Gaveta B', costo: 850.00, utilidad: 40, precio: 1190.00, iva: 190.40, precio_sin_iva: 1190.00, precio_con_iva: 1380.40 },
    { codigo: 'MAT002', nombre: 'Adhesivo Single Bond Universal 5ml', marca: '3M ESPE', cantidad: 2, stock_minimo: 4, categoria: 'Material Restaurador', proveedor: 'Dental Querétaro Express', ubicacion: 'Vitrina 2, Gaveta B', costo: 1200.00, utilidad: 35, precio: 1620.00, iva: 259.20, precio_sin_iva: 1620.00, precio_con_iva: 1879.20 },
    { codigo: 'MAT003', nombre: 'Sellador Clinpro Sealant', marca: '3M', cantidad: 7, stock_minimo: 5, categoria: 'Preventivo', proveedor: 'Depósito Dental Bajío', ubicacion: 'Gaveta Sillón 1', costo: 520.00, utilidad: 50, precio: 780.00, iva: 124.80, precio_sin_iva: 780.00, precio_con_iva: 904.80 },
    { codigo: 'MAT004', nombre: 'Flúor Barniz Duraphat 50mg/ml', marca: 'Colgate Oral', cantidad: 14, stock_minimo: 8, categoria: 'Preventivo', proveedor: 'Colgate Professional', ubicacion: 'Gaveta Sillón 1', costo: 380.00, utilidad: 45, precio: 551.00, iva: 88.16, precio_sin_iva: 551.00, precio_con_iva: 639.16 },
    { codigo: 'INS001', nombre: 'Guantes Nitrilo Rosa Talla S (Caja 100)', marca: 'Aurelia', cantidad: 4, stock_minimo: 10, categoria: 'Insumos de Protección', proveedor: 'Médica Central', ubicacion: 'Almacén 1', costo: 160.00, utilidad: 25, precio: 200.00, iva: 32.00, precio_sin_iva: 200.00, precio_con_iva: 232.00 },
    { codigo: 'FAR001', nombre: 'Mepivacaína 3% sin vasoconstrictor', marca: 'Zeyco', cantidad: 45, stock_minimo: 20, categoria: 'Anestesia & Fármacos', proveedor: 'Depósito Dental Bajío', ubicacion: 'Refrigerador Clínico', costo: 450.00, utilidad: 30, precio: 585.00, iva: 93.60, precio_sin_iva: 585.00, precio_con_iva: 678.60 }
  ];

  const stmt = db.prepare(`
    INSERT INTO catalogo_productos (codigo, nombre, marca, cantidad, stock_minimo, categoria, proveedor, ubicacion, costo, utilidad, precio, iva, precio_sin_iva, precio_con_iva)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  clinical.forEach(p => {
    stmt.run([p.codigo, p.nombre, p.marca, p.cantidad, p.stock_minimo, p.categoria, p.proveedor, p.ubicacion, p.costo, p.utilidad, p.precio, p.iva, p.precio_sin_iva, p.precio_con_iva], function(err) {
      if (!err) {
        db.run(`
          INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, motivo, usuario)
          VALUES (?, 'Entrada', ?, 'Carga inicial de inventario', 'raguilar')
        `, [this.lastID, p.cantidad]);
      }
    });
  });
  stmt.finalize(() => {
    if (typeof onDone === 'function') onDone();
  });
}

function seedDatabase(onAfterPatients) {
  const patients = [
    {
      expediente: 'PD185',
      nombre: 'Paola Pineda Lopez',
      foto: 'https://images.unsplash.com/photo-1543332164-6e82f355badc?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2014-05-25',
      lugar_nacimiento: 'Queretaro',
      calle: 'Caoba',
      num_exterior: '19',
      num_interior: 'B',
      colonia: 'San jose',
      municipio: 'Corregidora',
      estado: 'Querétaro',
      cp: '76250',
      telefono: '4422371299',
      celular: '4422371299',
      email: 'paola.pineda@ejemplo.com',
      rfc: 'PILP140525XXX',
      location_id: 1,
      padre_tutor: 'Sra. Mariana Lopez'
    },
    {
      expediente: 'PD180',
      nombre: 'Brenda Andrade Velazquez',
      foto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2011-03-12',
      lugar_nacimiento: 'Queretaro',
      calle: 'Av. Constituyentes',
      num_exterior: '230',
      colonia: 'El Carrizal',
      municipio: 'Querétaro',
      estado: 'Querétaro',
      cp: '76030',
      telefono: '4421112233',
      celular: '4421112233',
      email: 'brenda.andrade@ejemplo.com',
      rfc: 'AAVB110312XXX',
      location_id: 3,
      padre_tutor: 'Roberto Andrade'
    },
    {
      expediente: 'PD181',
      nombre: 'Danna Valentina De la Paz Rosas',
      foto: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2013-08-19',
      lugar_nacimiento: 'Queretaro',
      calle: 'Hacienda Grande',
      num_exterior: '45',
      colonia: 'El Jacal',
      municipio: 'Querétaro',
      estado: 'Querétaro',
      cp: '76180',
      telefono: '4423334455',
      celular: '4423334455',
      email: 'danna.paz@ejemplo.com',
      rfc: 'PARD130819XXX',
      location_id: 2,
      padre_tutor: 'Rosa Rosas'
    },
    {
      expediente: 'PD182',
      nombre: 'Luis Gerardo López Grappin',
      foto: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2015-11-04',
      lugar_nacimiento: 'Queretaro',
      calle: 'Paseo de la Constitución',
      num_exterior: '802',
      colonia: 'Arboledas',
      municipio: 'Querétaro',
      estado: 'Querétaro',
      cp: '76140',
      telefono: '4425556677',
      celular: '4425556677',
      email: 'gerardo.lopez@ejemplo.com',
      rfc: 'LOGL151104XXX',
      location_id: 1,
      padre_tutor: 'Gerardo López'
    },
    {
      expediente: 'PD183',
      nombre: 'Ethan Evia Mejía',
      foto: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2016-02-14',
      lugar_nacimiento: 'Queretaro',
      calle: 'Prol. Zaragoza',
      num_exterior: '105',
      colonia: 'Prados de la Capilla',
      municipio: 'Querétaro',
      estado: 'Querétaro',
      cp: '76176',
      telefono: '4427778899',
      celular: '4427778899',
      email: 'ethan.evia@ejemplo.com',
      rfc: 'EIME160214XXX',
      location_id: 3,
      padre_tutor: 'Ana Mejía'
    },
    {
      expediente: 'PD184',
      nombre: 'Amy Citlalli Lopez Ledesma',
      foto: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
      fecha_nacimiento: '2012-07-30',
      lugar_nacimiento: 'Queretaro',
      calle: 'Av. Candiles',
      num_exterior: '512',
      colonia: 'Candiles',
      municipio: 'Corregidora',
      estado: 'Querétaro',
      cp: '76903',
      telefono: '4429990011',
      celular: '4429990011',
      email: 'amy.lopez@ejemplo.com',
      rfc: 'LOLA120730XXX',
      location_id: 1,
      padre_tutor: 'Carlos López'
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO patients (expediente, nombre, foto, fecha_nacimiento, lugar_nacimiento, calle, num_exterior, num_interior, colonia, municipio, estado, cp, telefono, celular, email, rfc, padre_tutor, location_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  patients.forEach((p, index) => {
    stmt.run([
      p.expediente, p.nombre, p.foto, p.fecha_nacimiento, p.lugar_nacimiento,
      p.calle, p.num_exterior, p.num_interior || '', p.colonia, p.municipio,
      p.estado, p.cp, p.telefono, p.celular, p.email, p.rfc, p.padre_tutor,
      p.location_id || 1
    ], function(err) {
      if (!err) {
        const patientId = this.lastID;
        db.run(`
          INSERT INTO antecedentes (patient_id, generales, andrologicos, perinatales, signos_vitales, patologicos, heredo_familiares, no_patologicos, gineco_obstetricos)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          patientId,
          'Paciente en buen estado general. Sin alergias medicamentosas conocidas.',
          'No aplica.',
          'Nacido a término (39 SDG), parto eutócico sin complicaciones.',
          'TA: 100/65, FC: 84 lpm, FR: 20 rpm, Temp: 36.5 °C, Peso: 21 kg.',
          'Enfermedades de la infancia habituales (varicela a los 3 años). Ninguna cirugía.',
          'Madre sana, padre con hipertensión controlada. Abuela materna con DM2.',
          'Vivienda con todos los servicios. Cepillado dental 2 veces al día supervisado.',
          'No aplica.'
        ]);

        if (index === 0) {
          db.run(`
            INSERT INTO presupuestos (patient_id, folio, fecha, titulo, observaciones, total, descuento, estado, tipo_denticion)
            VALUES (?, 'ODO327', '2020-01-11', 'Tratamiento Integral Inicial', 'Se detectan lesiones cariosas en molares temporales 54 y 64. Profilaxis general requerida.', 3450.00, 0, 'Aprobado', 'pediatrico')
          `, [patientId], function(err2) {
            if (!err2) {
              const presupuestoId = this.lastID;
              db.run(`
                INSERT INTO presupuesto_items (presupuesto_id, diente, superficie, tratamiento_id, descripcion, precio_unitario, cantidad, total, estado, color)
                VALUES 
                  (?, 54, 'O', 1, 'Resina Oclusal (Diente 54)', 650.00, 1, 650.00, 'Realizado', '#ef4444'),
                  (?, 64, 'MO', 2, 'Resina 2 Superficies Mesio-Oclusal (Diente 64)', 850.00, 1, 850.00, 'En proceso', '#ef4444'),
                  (?, 55, 'O', 5, 'Sellador de Fosetas y Fisuras (Diente 55)', 450.00, 1, 450.00, 'Pendiente', '#3b82f6'),
                  (?, 65, 'O', 5, 'Sellador de Fosetas y Fisuras (Diente 65)', 450.00, 1, 450.00, 'Pendiente', '#3b82f6'),
                  (?, NULL, 'General', 7, 'Profilaxis y Aplicación Tópica de Flúor', 1050.00, 1, 1050.00, 'Realizado', '#10b981')
              `, [presupuestoId, presupuestoId, presupuestoId, presupuestoId, presupuestoId]);

              const initialOdonto = {
                54: { surfaces: { o: { condition: 'caries', treatment: 'Resina Oclusal', price: 650 } } },
                64: { surfaces: { o: { condition: 'caries', treatment: 'Resina 2 Superficies', price: 850 }, m: { condition: 'caries', treatment: 'Resina 2 Superficies', price: 0 } } },
                55: { surfaces: { o: { condition: 'sellador', treatment: 'Sellador', price: 450 } } },
                65: { surfaces: { o: { condition: 'sellador', treatment: 'Sellador', price: 450 } } }
              };

              db.run(`
                INSERT INTO odontogramas (presupuesto_id, patient_id, tipo_denticion, dientes_json)
                VALUES (?, ?, 'pediatrico', ?)
              `, [presupuestoId, patientId, JSON.stringify(initialOdonto)]);

              db.run(`
                INSERT INTO pagos (patient_id, presupuesto_id, folio_pago, fecha, monto, tipo_pago, notas)
                VALUES 
                  (?, ?, 'PAG-001', '2020-01-11', 1500.00, 'Efectivo', 'Anticipo al iniciar plan de tratamiento'),
                  (?, ?, 'PAG-002', '2020-01-25', 1000.00, 'Transferencia', 'Abono tras realización de profilaxis y resina 54')
              `, [patientId, presupuestoId, patientId, presupuestoId]);
            }
          });

          db.run(`
            INSERT INTO consentimientos (patient_id, folio, fecha, categoria, firmado)
            VALUES 
              (?, 'CI058', '2020-01-11', 'Pediatría', 1),
              (?, 'CI059', '2020-01-13', 'Ortodoncia', 0)
          `, [patientId, patientId]);
        }
      }
    });
  });
  stmt.finalize(() => {
    updateLocationsLinkage();
    seedClinicalProducts(seedInventarioSedes);
    seedConsultas();
    seedRecetas();
    if (typeof onAfterPatients === 'function') onAfterPatients();
  });
}

function seedRecetas() {
  db.get('SELECT COUNT(*) as count FROM recetas', (err, row) => {
    if (!err && row && row.count === 0) {
      const sampleMeds = [
        {
          medicamento: 'Amoxicilina Suspensión 250mg/5ml',
          dosis: '5 ml',
          frecuencia: 'Cada 8 horas',
          duracion: '7 días',
          indicaciones: 'Tomar con los alimentos. Completar el ciclo indicado.'
        },
        {
          medicamento: 'Ibuprofeno Suspensión 100mg/5ml',
          dosis: '7.5 ml',
          frecuencia: 'Cada 8 horas por 3 días',
          duracion: '3 días',
          indicaciones: 'Únicamente en caso de dolor o inflamación post-operatoria.'
        }
      ];

      db.run(`
        INSERT INTO recetas (patient_id, folio, fecha, doctor, cedula, diagnostico, peso, talla, temperatura, alergias, medicamentos_json, indicaciones_generales, location_id)
        VALUES (?, 'REC-101', date('now', 'localtime'), 'Dra. Rebeca Aguilar Ramos', 'Céd. Prof. 8472910 UNAM', 'Post-operatorio restauración resinas y selladores', '28.5 kg', '1.25 m', '36.5 °C', 'Negadas', ?, 'Dieta blanda por 24 hrs. Evitar alimentos con colorantes intensos o azúcares pegajosos. Mantener cepillado dental suave con pasta fluorada.', 1)
      `, [1, JSON.stringify(sampleMeds)]);
    }
  });
}

function ensureGuidePatientSeeded(onDone) {
  db.get("SELECT id FROM patients WHERE expediente = 'EXP-GUIA-001'", (err, existing) => {
    if (err || existing) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    db.run(
      `
      INSERT INTO patients (
        expediente, nombre, foto, fecha_nacimiento, lugar_nacimiento,
        calle, num_exterior, num_interior, colonia, municipio, estado, cp,
        telefono, celular, email, rfc, activo, padre_tutor, location_id, doctor_id
      ) VALUES (
        'EXP-GUIA-001',
        'Paciente de Prueba (Guía Médica)',
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
        '1992-06-15',
        'Querétaro, Qro.',
        'Av. Constituyentes (Ejemplo)',
        '100',
        'Cons. 1',
        'Centro',
        'Querétaro',
        'Querétaro',
        '76000',
        '4420000001',
        '4420000001',
        'guia.medica@konenekoh.com',
        'XAXX010101000',
        1,
        '',
        1,
        1
      )
      `,
      function (errIns) {
        if (errIns) return;
        const pid = this.lastID;

        // 1. Antecedentes clínicos de referencia
        db.run(
          `
          INSERT INTO antecedentes (
            patient_id, generales, signos_vitales, patologicos, heredo_familiares, no_patologicos
          ) VALUES (?, ?, ?, ?, ?, ?)
          `,
          [
            pid,
            'Paciente sano ASA I. Expediente modelo de referencia para el médico: muestra el llenado recomendado de historia clínica, odontograma adulto FDI, nota SOAP sellada y receta.',
            'TA: 118/76 mmHg · FC: 72 lpm · Temp: 36.4 °C · Peso: 70 kg · Talla: 1.72 m',
            'Alergia documentada a Penicilina (rash cutáneo en 2019). Extracción de terceros molares inferiores (2021) sin complicaciones. Sin cardiopatías ni diabetes.',
            'Padre con hipertensión arterial controlada. Madre sana.',
            'Higiene bucal: cepillado 3 veces al día y uso de hilo dental. Tabaquismo negado. Alcoholismo ocasional social.',
          ]
        );

        // 2. Presupuesto y Odontograma Adulto de ejemplo
        db.run(
          `
          INSERT INTO presupuestos (patient_id, folio, fecha, titulo, observaciones, total, descuento, estado, tipo_denticion)
          VALUES (?, 'GUIA-001', date('now', 'localtime'), 'Ejemplo de Plan Integral Adulto', 'Presupuesto guía de referencia para el médico: incluye resina, endodoncia y profilaxis.', 4450.00, 0, 'Aprobado', 'adulto')
          `,
          [pid],
          function (errPres) {
            if (errPres) return;
            const presId = this.lastID;
            db.run(
              `
              INSERT INTO presupuesto_items (presupuesto_id, diente, superficie, tratamiento_id, descripcion, precio_unitario, cantidad, total, estado, color)
              VALUES
                (?, 16, 'O', 1, 'Resina Estética Oclusal (Pieza 16)', 950.00, 1, 950.00, 'Realizado', '#00b4d8'),
                (?, 36, 'MO', 1, 'Reconstrucción Mesio-Oclusal (Pieza 36)', 1200.00, 1, 1200.00, 'En proceso', '#ef4444'),
                (?, 26, 'General', 4, 'Corona Estética Zirconia (Pieza 26)', 2300.00, 1, 2300.00, 'Pendiente', '#f59e0b')
              `,
              [presId, presId, presId]
            );

            const guideOdonto = {
              16: { surfaces: { o: { condition: 'resina', treatment: 'Resina Estética', price: 950 } } },
              36: { surfaces: { o: { condition: 'caries', treatment: 'Reconstrucción', price: 1200 }, m: { condition: 'caries', treatment: 'Reconstrucción', price: 0 } } },
              26: { surfaces: { o: { condition: 'corona', treatment: 'Corona Zirconia', price: 2300 } } },
            };
            db.run(
              `INSERT INTO odontogramas (presupuesto_id, patient_id, tipo_denticion, dientes_json) VALUES (?, ?, 'adulto', ?)`,
              [presId, pid, JSON.stringify(guideOdonto)]
            );

            db.run(
              `
              INSERT INTO pagos (patient_id, presupuesto_id, folio_pago, fecha, monto, tipo_pago, notas)
              VALUES (?, ?, 'PAG-GUIA-01', date('now', 'localtime'), 1500.00, 'Transferencia SPEI', 'Anticipo de ejemplo para consultar Estado de Cuenta')
              `,
              [pid, presId]
            );
          }
        );

        // 3. Nota de Evolución Clínica SOAP de ejemplo (firmada y sellada)
        const nowIso = new Date().toISOString();
        const fechaStr = nowIso.split('T')[0];
        const guideNote = {
          patient_id: pid,
          doctor_id: 1,
          doctor_nombre: 'Dra. Rebeca Aguilar Ramos',
          doctor_cedula: 'CED. PROF. 8745192 · ESP. 491028',
          location_id: 1,
          fecha: fechaStr,
          motivo_atencion: 'Ejemplo: Sensibilidad leve al frío en cuadrante superior derecho',
          exploracion_clinica: 'Tejidos blandos sin alteraciones. Pieza 16 con restauración previa filtrada; respuesta pulpar normal a pruebas térmicas.',
          diagnostico: 'Caries secundaria en pieza 16 sin compromiso pulpar',
          nota: 'Ejemplo SOAP: Bajo anestesia local (Articaína 4% con epinefrina 1:100,000), aislamiento absoluto con dique de hule, remoción de tejido cariado y colocación de resina nanohíbrida tono A2. Ajuste oclusal verificado con papel de articular.',
          plan_tratamiento: 'Control en 7 días y continuar con reconstrucción de pieza 36.',
          signos_vitales: 'TA: 118/76 mmHg · FC: 72 lpm · Temp: 36.4 °C',
          created_at: nowIso,
        };
        const integrityHash = computeNoteIntegrityHash(guideNote);
        db.run(
          `
          INSERT INTO notas_evolucion (
            patient_id, doctor_id, doctor_nombre, doctor_cedula, location_id, fecha,
            motivo_atencion, exploracion_clinica, diagnostico, nota, plan_tratamiento,
            signos_vitales, estatus, sellada, sellada_en, hash_integridad, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVA', 1, ?, ?, ?, ?)
          `,
          [
            guideNote.patient_id, guideNote.doctor_id, guideNote.doctor_nombre, guideNote.doctor_cedula,
            guideNote.location_id, guideNote.fecha, guideNote.motivo_atencion, guideNote.exploracion_clinica,
            guideNote.diagnostico, guideNote.nota, guideNote.plan_tratamiento, guideNote.signos_vitales,
            nowIso, integrityHash, nowIso, nowIso,
          ]
        );

        // 4. Receta médica de ejemplo (respetando alergia a Penicilina)
        const guideMeds = [
          {
            medicamento: 'Clindamicina 300 mg Cápsulas',
            dosis: '1 cápsula',
            frecuencia: 'Cada 8 horas',
            duracion: '7 días',
            indicaciones: 'Alternativa segura por alergia documentada a Penicilina. Tomar con un vaso completo de agua.',
          },
          {
            medicamento: 'Paracetamol 500 mg Tabletas',
            dosis: '1 tableta',
            frecuencia: 'Cada 8 horas',
            duracion: '3 días',
            indicaciones: 'Solo en caso de molestia post-operatoria.',
          },
        ];
        db.run(
          `
          INSERT INTO recetas (
            patient_id, folio, fecha, doctor, cedula, diagnostico,
            peso, talla, temperatura, alergias, medicamentos_json, indicaciones_generales, location_id
          ) VALUES (?, 'REC-GUIA-01', date('now', 'localtime'), 'Dra. Rebeca Aguilar Ramos', 'Céd. Prof. 8745192', 'Ejemplo: Manejo post-operatorio paciente alérgico a betalactámicos', '70 kg', '1.72 m', '36.4 °C', 'Penicilina', ?, 'Ejemplo de indicaciones generales: Evitar alimentos muy duros o calientes durante las próximas 24 horas.', 1)
          `,
          [pid, JSON.stringify(guideMeds)],
          () => {
            if (typeof onDone === 'function') onDone();
          }
        );
      }
    );
  });
}
