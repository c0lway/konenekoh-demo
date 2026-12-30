import {
  Patient, Antecedentes, Presupuesto, PresupuestoItem, 
  PagosSummary, Pago, Producto, MovimientoInventario, 
  Tratamiento, Consentimiento, OdontogramState, Consulta,
  Location, DashboardData, ClinicaConfig, RecetaMedica,
  NotaEvolucion, Doctor, UserAccount, LicenciaStatus,
  CatalogoCie10, PacienteDiagnostico
} from '../types';
import cie10SeedRaw from '../../server/seeds/cie10OdontologicoData.json';
import { version as APP_VERSION } from '../../package.json';
import {
  normalizeCie10Search,
  VALID_FDI_SET,
  validarCompatibilidadCie10Frontend,
} from '../utils/cie10';

const STORAGE_KEYS = {
  CONFIG: 'konenekoh_demo_config',
  LOCATIONS: 'konenekoh_demo_locations',
  PATIENTS: 'konenekoh_demo_patients',
  CONSULTAS: 'konenekoh_demo_consultas',
  PRODUCTOS: 'konenekoh_demo_productos',
  TRATAMIENTOS: 'konenekoh_demo_tratamientos',
  LICENCIA: 'konenekoh_demo_licencia',
  ANTECEDENTES: 'konenekoh_demo_antecedentes',
  PRESUPUESTOS: 'konenekoh_demo_presupuestos',
  PAGOS: 'konenekoh_demo_pagos',
  MOVIMIENTOS: 'konenekoh_demo_movimientos',
  CONSENTIMIENTOS: 'konenekoh_demo_consentimientos',
  RECETAS: 'konenekoh_demo_recetas',
  DOCTORS: 'konenekoh_demo_doctors',
  USUARIOS: 'konenekoh_demo_usuarios',
};

// INITIAL SEED DATA FOR DEMO MODE
const DEFAULT_CONFIG: ClinicaConfig = {
  nombre_comercial: 'KoneneKoh SmileMaker',
  eslogan: 'Dental Suite · Gestión Odontológica',
  logotipo_url: '',
  direccion: 'Campos Elíseos 204, Piso 5, Consultorio 502, Polanco, CDMX',
  telefono: '55 6969 3576',
  whatsapp: '55 6969 3576',
  email: 'coldway@hotmail.com',
  sitio_web: 'https://konenekoh.com',
  rfc: 'KSM210815AB3',
  responsable_sanitario: 'Dra. Sofía Alarcón Valdés',
  cedula_profesional: 'CED-ODON-8849201',
  registro_ssa: 'COFEPRIS-24-09-CDMX-884',
  color_primario: '#0D9488',
  color_secundario: '#0F3D4C',
  nota_pie_presupuesto: 'Presupuesto válido por 30 días naturales. Los tratamientos se pagan conforme avanzan las citas.',
  nota_pie_receta: 'Favor de no automedicarse. Cualquier duda o reacción adversa comunicarse de inmediato al teléfono de urgencias 24/7.',
  whatsapp_tpl_saludo: 'Hola {paciente}, le saludamos de {clinica}.',
  whatsapp_tpl_cita_recordatorio: 'Hola {paciente}, le recordamos su cita hoy en {clinica} a las {hora} hrs con {doctor}.',
  whatsapp_tpl_cita_confirmacion: 'Hola {paciente}, le confirmamos su cita en {clinica} el {fecha} a las {hora} hrs con {doctor}.',
  whatsapp_tpl_presupuesto: 'Hola {paciente}, le compartimos su presupuesto {folio} de {clinica} por un total de ${total} MXN.\n\n{detalle}\nPara dudas o agendar su cita, contáctenos al {telefono}.',
};

const DEFAULT_LOCATIONS: Location[] = [
  { id: 1, nombre: 'KoneneKoh Matriz Polanco', codigo: 'POL', direccion: 'Campos Elíseos 204, Polanco, CDMX', telefono: '55 6969 3576', color: '#0077b6', activo: 1, total_pacientes: 3, citas_hoy: 2 },
  { id: 2, nombre: 'KoneneKoh Sede Satélite', codigo: 'SAT', direccion: 'Circuito Novelistas 48, Cd. Satélite', telefono: '55 6969 3576', color: '#2ec4b6', activo: 1, total_pacientes: 1, citas_hoy: 1 },
  { id: 3, nombre: 'KoneneKoh Sede Pedregal', codigo: 'PED', direccion: 'Periférico Sur 4120, Jardines del Pedregal', telefono: '55 6969 3576', color: '#7209b7', activo: 1, total_pacientes: 1, citas_hoy: 1 },
  { id: 4, nombre: 'KoneneKoh Sede Santa Fe', codigo: 'SFE', direccion: 'Vasco de Quiroga 3800, Santa Fe', telefono: '55 6969 3576', color: '#f77f00', activo: 1, total_pacientes: 0, citas_hoy: 0 },
];

const DEFAULT_PATIENTS: Patient[] = [
  {
    id: 1,
    expediente: 'EXP-001-POL',
    nombre: 'Mateo García Torres',
    fecha_nacimiento: '2018-05-14', // 8 years old - Pediatric minor
    lugar_nacimiento: 'Ciudad de México',
    calle: 'Horacio',
    num_exterior: '120',
    colonia: 'Polanco',
    municipio: 'Miguel Hidalgo',
    estado: 'CDMX',
    cp: '11550',
    telefono: '55 4123 9988',
    celular: '55 9876 5432',
    email: 'familia.garcia@gmail.com',
    rfc: 'GATM180514HDF',
    activo: 1,
    padre_tutor: 'Lic. Roberto García Méndez (Padre) y Dra. Mariana Torres Ruiz (Madre)',
    location_id: 1,
    location_nombre: 'KoneneKoh Matriz Polanco',
    location_codigo: 'POL',
    location_color: '#0077b6',
    created_at: '2026-01-15 10:00:00'
  },
  {
    id: 2,
    expediente: 'EXP-002-SAT',
    nombre: 'Sofía Hernández Cruz',
    fecha_nacimiento: '2012-11-20', // 14 years old - Pediatric minor
    lugar_nacimiento: 'Naucalpan',
    calle: 'Circuito Héroes',
    num_exterior: '35',
    colonia: 'Ciudad Satélite',
    municipio: 'Naucalpan de Juárez',
    estado: 'Estado de México',
    cp: '53100',
    telefono: '55 5562 1199',
    celular: '55 1122 3344',
    email: 'patricia.cruz@outlook.com',
    activo: 1,
    padre_tutor: 'Sra. Patricia Cruz Salazar (Madre)',
    location_id: 2,
    location_nombre: 'KoneneKoh Sede Satélite',
    location_codigo: 'SAT',
    location_color: '#2ec4b6',
    created_at: '2026-02-10 12:30:00'
  },
  {
    id: 3,
    expediente: 'EXP-003-POL',
    nombre: 'Carlos Méndez Ruiz',
    fecha_nacimiento: '1992-03-08', // Adult
    lugar_nacimiento: 'Guadalajara, Jal.',
    calle: 'Arquímedes',
    num_exterior: '45',
    colonia: 'Polanco',
    municipio: 'Miguel Hidalgo',
    estado: 'CDMX',
    cp: '11560',
    telefono: '55 5281 7700',
    celular: '55 3344 5566',
    email: 'carlos.mendez@empresa.com',
    activo: 1,
    padre_tutor: '',
    location_id: 1,
    location_nombre: 'KoneneKoh Matriz Polanco',
    location_codigo: 'POL',
    location_color: '#0077b6',
    created_at: '2026-03-05 09:15:00'
  },
  {
    id: 4,
    expediente: 'EXP-004-PED',
    nombre: 'Elena Ramos Villanueva',
    fecha_nacimiento: '1998-07-25', // Adult
    lugar_nacimiento: 'Puebla, Pue.',
    calle: 'Av. de las Fuentes',
    num_exterior: '180',
    colonia: 'Jardines del Pedregal',
    municipio: 'Álvaro Obregón',
    estado: 'CDMX',
    cp: '01900',
    telefono: '55 5652 3311',
    celular: '55 7788 9900',
    email: 'elena.ramos@estudio.mx',
    activo: 1,
    padre_tutor: '',
    location_id: 3,
    location_nombre: 'KoneneKoh Sede Pedregal',
    location_codigo: 'PED',
    location_color: '#7209b7',
    created_at: '2026-04-12 16:45:00'
  },
  {
    id: 99,
    expediente: 'EXP-GUIA-001',
    nombre: 'Paciente de Prueba (Guía Médica)',
    foto: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
    fecha_nacimiento: '1992-06-15',
    lugar_nacimiento: 'Querétaro, Qro.',
    calle: 'Av. Constituyentes (Ejemplo)',
    num_exterior: '100',
    colonia: 'Centro',
    municipio: 'Querétaro',
    estado: 'Querétaro',
    cp: '76000',
    telefono: '442 000 0001',
    celular: '442 000 0001',
    email: 'guia.medica@konenekoh.com',
    activo: 1,
    padre_tutor: '',
    location_id: 1,
    location_nombre: 'KoneneKoh Matriz Polanco',
    location_codigo: 'POL',
    location_color: '#00b4d8',
    created_at: '2026-11-25 00:00:00'
  }
];

const DEFAULT_TRATAMIENTOS: Tratamiento[] = [
  { id: 1, codigo: 'TRAT-01', nombre: 'Resina Estética Fotocurable', categoria: 'Operatoria', precio: 850, color_sugerido: '#00b4d8' },
  { id: 2, codigo: 'TRAT-02', nombre: 'Limpieza y Profilaxis Ultrasónica', categoria: 'Prevención', precio: 600, color_sugerido: '#2ec4b6' },
  { id: 3, codigo: 'TRAT-03', nombre: 'Sellador de Fosetas y Fisuras', categoria: 'Prevención', precio: 450, color_sugerido: '#7209b7' },
  { id: 4, codigo: 'TRAT-04', nombre: 'Pulpotomía Pediátrica', categoria: 'Endodoncia', precio: 1200, color_sugerido: '#e63946' },
  { id: 5, codigo: 'TRAT-05', nombre: 'Corona de Acero Cromo Infantil', categoria: 'Rehabilitación', precio: 1800, color_sugerido: '#f77f00' },
  { id: 6, codigo: 'TRAT-06', nombre: 'Blanqueamiento Dental Láser LED', categoria: 'Estética', precio: 3500, color_sugerido: '#48cae4' },
  { id: 7, codigo: 'TRAT-07', nombre: 'Extracción Simple Temporal', categoria: 'Cirugía', precio: 750, color_sugerido: '#d90429' },
  { id: 8, codigo: 'TRAT-08', nombre: 'Ortodoncia Inicial Interceptiva', categoria: 'Ortodoncia', precio: 6500, color_sugerido: '#0f4c5c' },
];

const DEFAULT_PRODUCTOS: Producto[] = [
  {
    id: 1,
    codigo: 'RES-3M-A2',
    nombre: 'Resina Filtek Z250 Tono A2 (3M)',
    categoria: 'Operatoria',
    cantidad: 18,
    stock_minimo: 5,
    costo: 480,
    utilidad: 370,
    precio: 850,
    iva: 136,
    precio_sin_iva: 850,
    precio_con_iva: 986,
    location_id: 1,
    location_nombre: 'KoneneKoh Matriz Polanco'
  },
  {
    id: 2,
    codigo: 'ANES-MEPI',
    nombre: 'Mepivacaína 2% con Epinefrina (Zeyco)',
    categoria: 'Anestesia',
    cantidad: 3,
    stock_minimo: 8,
    costo: 620,
    utilidad: 480,
    precio: 1100,
    iva: 176,
    precio_sin_iva: 1100,
    precio_con_iva: 1276,
    location_id: 1,
    location_nombre: 'KoneneKoh Matriz Polanco',
    alerta_bajo_stock: true
  },
  {
    id: 3,
    codigo: 'SELL-HELI',
    nombre: 'Sellador Helioseal F Fluoruro (Ivoclar)',
    categoria: 'Prevención',
    cantidad: 12,
    stock_minimo: 4,
    costo: 340,
    utilidad: 110,
    precio: 450,
    iva: 72,
    precio_sin_iva: 450,
    precio_con_iva: 522,
    location_id: 2,
    location_nombre: 'KoneneKoh Sede Satélite'
  },
  {
    id: 4,
    codigo: 'GUAN-NITR-M',
    nombre: 'Guantes de Nitrilo Rosa Talla M',
    categoria: 'Bioseguridad',
    cantidad: 2,
    stock_minimo: 5,
    costo: 160,
    utilidad: 90,
    precio: 250,
    iva: 40,
    precio_sin_iva: 250,
    precio_con_iva: 290,
    location_id: 3,
    location_nombre: 'KoneneKoh Sede Pedregal',
    alerta_bajo_stock: true
  },
];

const todayStr = new Date().toISOString().split('T')[0];

const DEFAULT_CONSULTAS: Consulta[] = [
  {
    id: 1,
    patient_id: 1,
    paciente_nombre: 'Mateo García Torres',
    paciente_expediente: 'EXP-001-POL',
    fecha: todayStr,
    hora_inicio: '10:00',
    hora_fin: '10:45',
    duracion_minutos: 45,
    motivo: 'Revisión semestral y colocación de selladores en molares',
    tratamiento_realizado: 'Sellador en piezas 55 y 65',
    diagnostico: 'Caries incipiente controlada',
    notas: 'Paciente cooperador, premio sticker otorgado.',
    doctor: 'Dr. Roberto Aguilar',
    sillon: 'Sillón Pediatría 1',
    estado: 'Completada',
    location_id: 1
  },
  {
    id: 2,
    patient_id: 2,
    paciente_nombre: 'Sofía Hernández Cruz',
    paciente_expediente: 'EXP-002-SAT',
    fecha: todayStr,
    hora_inicio: '12:30',
    hora_fin: '13:15',
    duracion_minutos: 45,
    motivo: 'Ajuste de arco ortodoncia superior',
    tratamiento_realizado: 'Cambio de ligas elásticas color turquesa',
    diagnostico: 'Avance de alineación 80%',
    notas: 'Próxima cita en 4 semanas.',
    doctor: 'Dra. Sofía Alarcón',
    sillon: 'Sillón Ortodoncia 2',
    estado: 'En atención',
    location_id: 2
  },
  {
    id: 3,
    patient_id: 3,
    paciente_nombre: 'Carlos Méndez Ruiz',
    paciente_expediente: 'EXP-003-POL',
    fecha: todayStr,
    hora_inicio: '16:00',
    hora_fin: '17:00',
    duracion_minutos: 60,
    motivo: 'Obturación con resina estética pieza 16',
    tratamiento_realizado: 'Resina compuesto O-V',
    diagnostico: 'Sensibilidad a bebidas frías',
    notas: '',
    doctor: 'Dr. Roberto Aguilar',
    sillon: 'Sillón General 1',
    estado: 'Programada',
    location_id: 1
  }
];

const DEFAULT_LICENCIA: LicenciaStatus = {
  hasLicense: true,
  valid: true,
  expired: false,
  isReadOnly: false,
  daysRemaining: 365,
  tipo: 'ANUAL',
  titular: 'KoneneKoh Demo Interactivo',
  email: 'coldway@hotmail.com',
  codigo: 'KK-2026-DEMO-OFFLINE',
  fecha_expiracion: '2027-11-06',
  auto_renovacion: 1,
  sucursales_max: 5,
  version_instalada: APP_VERSION,
  actualizaciones_habilitadas: true
};

const DEFAULT_DOCTORS: Doctor[] = [
  {
    id: 1,
    nombre: 'Dra. Rebeca Aguilar',
    especialidad: 'Odontopediatría Integral & Ortodoncia Temprana',
    sillon: 'Sillón 1 (Pediatría)',
    cedula: 'CED. PROF. 8745192 · ESP. 491028',
    telefono: '55 6969 3576',
    whatsapp: '5215569693576',
    email: 'coldway@hotmail.com',
    location_id: 1,
    tarifa: '$600 - $1,200',
    horario: 'Lunes a Sábado · 09:00 - 18:00',
    foto: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300',
    activo: 1
  },
  {
    id: 2,
    nombre: 'Dr. Carlos Ramos',
    especialidad: 'Ortodoncia Avanzada & Alineadores Invisibles',
    sillon: 'Sillón 2 (Ortodoncia)',
    cedula: 'CED. PROF. 9382014 · ESP. 582103',
    telefono: '55 6969 3576',
    whatsapp: '5215569693576',
    email: 'coldway@hotmail.com',
    location_id: 2,
    tarifa: '$700 - $1,500',
    horario: 'Lunes a Viernes · 10:00 - 19:00',
    foto: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=300',
    activo: 1
  }
];

const DEFAULT_USUARIOS: UserAccount[] = [
  { id: 1, username: 'raguilar', nombre: 'Dr. Roberto Aguilar', email: 'raguilar@konenekoh.com', rol: 'admin', doctor_id: 1, location_id: 1, activo: 1 },
  { id: 2, username: 'recepcion', nombre: 'Mariana Solís', email: 'recepcion@konenekoh.com', rol: 'recepcion', location_id: 1, activo: 1 },
  { id: 3, username: 'dra.rebeca', nombre: 'Dra. Rebeca Aguilar', email: 'rebeca.aguilar@konenekoh.com', rol: 'medico', doctor_id: 1, location_id: 1, activo: 1 },
  { id: 4, username: 'dr.carlos', nombre: 'Dr. Carlos Ramos', email: 'carlos.ramos@konenekoh.com', rol: 'medico', doctor_id: 2, location_id: 2, activo: 1 }
];

const DEFAULT_PRESUPUESTOS: Presupuesto[] = [
  {
    id: 101,
    patient_id: 1,
    folio: 'PRES-2026-0101',
    fecha: todayStr,
    titulo: 'Plan Integral Odontopediatría (Fase I)',
    observaciones: 'Selladores preventivos y rehabilitación molar infantil.',
    total: 3150,
    descuento: 0,
    estado: 'En proceso',
    tipo_denticion: 'mixto',
    total_items: 3,
    items: [
      { id: 1001, presupuesto_id: 101, diente: 55, superficie: 'o', tratamiento_id: 3, descripcion: 'Sellador de Fosetas y Fisuras (P55)', precio_unitario: 450, cantidad: 1, descuento: 0, total: 450, estado: 'Realizado', color: '#7209b7' },
      { id: 1002, presupuesto_id: 101, diente: 65, superficie: 'o', tratamiento_id: 1, descripcion: 'Resina Estética Fotocurable (P65)', precio_unitario: 900, cantidad: 1, descuento: 0, total: 900, estado: 'Realizado', color: '#00b4d8' },
      { id: 1003, presupuesto_id: 101, diente: 75, superficie: 'o', tratamiento_id: 5, descripcion: 'Corona de Acero Cromo Infantil (P75)', precio_unitario: 1800, cantidad: 1, descuento: 0, total: 1800, estado: 'Pendiente', color: '#f77f00' }
    ],
    odontograma: {
      tipo_denticion: 'mixto',
      dientes: {
        55: { surfaces: { o: { condition: 'sellador', treatment: 'Sellador de Fosetas y Fisuras', price: 450, color: '#7209b7' } } },
        65: { surfaces: { o: { condition: 'obturado', treatment: 'Resina Estética Fotocurable', price: 900, color: '#00b4d8' } } },
        75: { state: 'corona', surfaces: { o: { condition: 'caries', treatment: 'Corona de Acero Cromo Infantil', price: 1800, color: '#f77f00' } } }
      }
    }
  },
  {
    id: 102,
    patient_id: 2,
    folio: 'PRES-2026-0102',
    fecha: todayStr,
    titulo: 'Ortodoncia Interceptiva + Profilaxis',
    observaciones: 'Control mensual de arco superior.',
    total: 7100,
    descuento: 0,
    estado: 'Aprobado',
    tipo_denticion: 'adulto',
    total_items: 2,
    items: [
      { id: 1004, presupuesto_id: 102, diente: 16, superficie: 'v', tratamiento_id: 8, descripcion: 'Ortodoncia Inicial Interceptiva', precio_unitario: 6500, cantidad: 1, descuento: 0, total: 6500, estado: 'En proceso', color: '#0f4c5c' },
      { id: 1005, presupuesto_id: 102, diente: 26, superficie: 'o', tratamiento_id: 2, descripcion: 'Limpieza y Profilaxis Ultrasónica', precio_unitario: 600, cantidad: 1, descuento: 0, total: 600, estado: 'Realizado', color: '#2ec4b6' }
    ],
    odontograma: {
      tipo_denticion: 'adulto',
      dientes: {
        16: { surfaces: { v: { condition: 'obturado', treatment: 'Ortodoncia Inicial Interceptiva', price: 6500, color: '#0f4c5c' } } }
      }
    }
  }
];

const DEFAULT_PAGOS: Pago[] = [
  {
    id: 201,
    patient_id: 1,
    presupuesto_id: 101,
    folio_pago: 'PAG-2026-0201',
    fecha: todayStr,
    monto: 1350,
    tipo_pago: 'Tarjeta de Crédito / Débito',
    notas: 'Anticipo inicial (Sellador + Resina)',
    created_at: new Date().toISOString()
  },
  {
    id: 202,
    patient_id: 2,
    presupuesto_id: 102,
    folio_pago: 'PAG-2026-0202',
    fecha: todayStr,
    monto: 3500,
    tipo_pago: 'Transferencia SPEI',
    notas: 'Primer abono de ortodoncia',
    created_at: new Date().toISOString()
  }
];

const DEFAULT_RECETAS: RecetaMedica[] = [
  {
    id: 301,
    patient_id: 1,
    folio: 'REC-2026-0301',
    fecha: todayStr,
    doctor: 'Dra. Rebeca Aguilar',
    cedula: 'CED. PROF. 8745192 · ESP. 491028',
    diagnostico: 'Control post-operatorio selladores y profilaxis pediátrica',
    peso: '24 kg',
    talla: '122 cm',
    temperatura: '36.5 °C',
    alergias: 'Ninguna conocida',
    medicamentos: [
      { nombre: 'Ibuprofeno Suspensión Pediátrica 100mg/5mL', dosis: '5 mL cada 8 horas', duracion: '3 días', indicacion: 'Solo si presenta molestia al masticar' },
      { nombre: 'Enjuague Dental Fluoruro Infantil 0.05%', dosis: '10 mL después del cepillado nocturno', duracion: '30 días', indicacion: 'No ingerir ni enjuagar con agua después' }
    ],
    indicaciones_generales: 'Cepillado dental suave 3 veces al día con supervisión de padres.',
    location_id: 1,
    estatus: 'ACTIVA',
    paciente_nombre: 'Mateo García Torres',
    paciente_expediente: 'EXP-001-POL',
    sucursal_nombre: 'KoneneKoh Matriz Polanco'
  }
];

const DEFAULT_SEED_NOTAS_P1: NotaEvolucion[] = [
  {
    id: 401,
    patient_id: 1,
    doctor_id: 1,
    doctor_nombre: 'Dra. Rebeca Aguilar',
    doctor_cedula: 'CED. PROF. 8745192',
    location_id: 1,
    sucursal_nombre: 'KoneneKoh Matriz Polanco',
    fecha: todayStr,
    motivo_atencion: 'Revisión semestral pediátrica y aplicación de sellador preventivo',
    exploracion_clinica: 'Mucosas hidratadas, sin inflamación gingival. Órganos 55 y 65 con surcos profundos.',
    diagnostico: 'Surcos profundos susceptibles a caries en molar 55; caries incipiente controlada en 65.',
    nota: 'Se realiza profilaxis previa, aislamiento relativo y colocación de sellador fotopolimerizable en pieza 55 y resina preventiva en 65. Paciente cooperador.',
    plan_tratamiento: 'Cita de control para colocación de corona acero cromo en pieza 75 en 15 días.',
    signos_vitales: 'Peso: 24 kg | Temp: 36.5°C',
    estatus: 'ACTIVA',
    sellada: 1,
    sellada_en: new Date().toISOString(),
    hash_integridad: 'DEMO-SHA256-OK',
    created_at: new Date().toISOString()
  }
];

const DEFAULT_CIE10_CATALOGO: CatalogoCie10[] = (cie10SeedRaw as Omit<CatalogoCie10, 'id'>[]).map(
  (item, idx) => ({
    id: idx + 1,
    codigo: item.codigo,
    descripcion: item.descripcion,
    categoria: item.categoria,
    sexo_aplicable: item.sexo_aplicable || 'AMBOS',
    edad_minima: Number(item.edad_minima ?? 0),
    edad_maxima: Number(item.edad_maxima ?? 120),
    edad_minima_meses: Number(item.edad_minima_meses ?? 0),
    activo: item.activo ?? 1,
  })
);

const DEFAULT_SEED_DIAGNOSTICOS_P1: PacienteDiagnostico[] = (() => {
  const k021 = DEFAULT_CIE10_CATALOGO.find((c) => c.codigo === 'K02.1') || DEFAULT_CIE10_CATALOGO[0];
  return [
    {
      id: 701,
      paciente_id: 1,
      catalogo_cie10_id: k021.id,
      codigo: k021.codigo,
      descripcion: k021.descripcion,
      categoria: k021.categoria,
      sexo_aplicable: k021.sexo_aplicable,
      edad_minima: k021.edad_minima,
      edad_maxima: k021.edad_maxima,
      edad_minima_meses: k021.edad_minima_meses,
      organo_dentario_fdi: '65',
      notas_clinicas: 'Lesión cariosa dentinaria en surco oclusal de molar temporal 65, sin compromiso pulpar aparente.',
      tipo_diagnostico: 'Definitivo',
      fecha_registro: todayStr,
      odontologo_id: 1,
      odontologo_nombre: 'Dra. Rebeca Aguilar',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
})();

class LocalStorageMockDB {
  private getItem<T>(key: string, defaultVal: T): T {
    try {
      const data = localStorage.getItem(key);
      if (!data) {
        localStorage.setItem(key, JSON.stringify(defaultVal));
        return defaultVal;
      }
      return JSON.parse(data);
    } catch {
      return defaultVal;
    }
  }

  private setItem<T>(key: string, val: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }
  }

  // Config
  getConfig(): ClinicaConfig {
    return this.getItem(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
  }
  updateConfig(data: Partial<ClinicaConfig>): ClinicaConfig {
    const curr = this.getConfig();
    const updated = { ...curr, ...data, updated_at: new Date().toISOString() };
    this.setItem(STORAGE_KEYS.CONFIG, updated);
    return updated;
  }

  // Locations
  getLocations(): Location[] {
    return this.getItem(STORAGE_KEYS.LOCATIONS, DEFAULT_LOCATIONS);
  }
  createLocation(loc: Partial<Location>): Location {
    const list = this.getLocations();
    const newLoc: Location = {
      id: Date.now(),
      nombre: loc.nombre || 'Nueva Sede',
      codigo: loc.codigo || 'SUC',
      direccion: loc.direccion || '',
      telefono: loc.telefono || '',
      color: loc.color || '#00b4d8',
      horarios: loc.horarios || '',
      activo: 1,
      total_pacientes: 0,
      citas_hoy: 0
    };
    list.push(newLoc);
    this.setItem(STORAGE_KEYS.LOCATIONS, list);
    return newLoc;
  }
  updateLocation(id: number, data: Partial<Location>): void {
    const list = this.getLocations();
    const idx = list.findIndex(l => l.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...data };
      this.setItem(STORAGE_KEYS.LOCATIONS, list);
    }
  }
  deleteLocation(id: number): void {
    const list = this.getLocations().filter(l => l.id !== id);
    this.setItem(STORAGE_KEYS.LOCATIONS, list);
  }

  // Patients
  getPatients(search?: string, locationId?: string | number): Patient[] {
    let list = this.getItem<Patient[]>(STORAGE_KEYS.PATIENTS, DEFAULT_PATIENTS);
    if (locationId && locationId !== 'all') {
      list = list.filter(p => p.location_id === Number(locationId));
    }
    if (search && search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(p =>
        p.nombre.toLowerCase().includes(q) ||
        (p.expediente && p.expediente.toLowerCase().includes(q)) ||
        (p.telefono && p.telefono.includes(q)) ||
        (p.celular && p.celular.includes(q))
      );
    }
    return list;
  }
  getPatient(id: number): Patient | undefined {
    return this.getPatients().find(p => p.id === id);
  }
  createPatient(data: Partial<Patient>): Patient {
    const list = this.getItem<Patient[]>(STORAGE_KEYS.PATIENTS, DEFAULT_PATIENTS);
    const id = Date.now();
    const locId = data.location_id || 1;
    const loc = this.getLocations().find(l => l.id === locId);
    const doc = data.doctor_id ? this.getDoctors().find(d => d.id === data.doctor_id) : undefined;
    const newP: Patient = {
      ...data,
      id,
      expediente: data.expediente || `EXP-${String(id).slice(-4)}-${loc?.codigo || 'POL'}`,
      nombre: data.nombre || 'Nuevo Paciente',
      fecha_nacimiento: data.fecha_nacimiento || '2015-01-01',
      genero: data.genero || '',
      calle: data.calle || '',
      num_exterior: data.num_exterior || '',
      colonia: data.colonia || '',
      municipio: data.municipio || '',
      estado: data.estado || 'CDMX',
      cp: data.cp || '',
      telefono: data.telefono || '',
      celular: data.celular || '',
      email: data.email || '',
      rfc: data.rfc || '',
      activo: data.activo ?? 1,
      padre_tutor: data.padre_tutor || '',
      location_id: locId,
      location_nombre: loc?.nombre,
      location_codigo: loc?.codigo,
      location_color: loc?.color,
      doctor_id: data.doctor_id,
      doctor_nombre: doc?.nombre,
      doctor_especialidad: doc?.especialidad,
      doctor_foto: doc?.foto,
      created_at: new Date().toISOString()
    };
    list.unshift(newP);
    this.setItem(STORAGE_KEYS.PATIENTS, list);
    return newP;
  }
  updatePatient(id: number, data: Partial<Patient>): Patient {
    const list = this.getItem<Patient[]>(STORAGE_KEYS.PATIENTS, DEFAULT_PATIENTS);
    const idx = list.findIndex(p => p.id === id);
    if (idx !== -1) {
      const nextLocId = data.location_id ?? list[idx].location_id;
      const loc = nextLocId ? this.getLocations().find(l => l.id === nextLocId) : undefined;
      const nextDocId = data.doctor_id ?? list[idx].doctor_id;
      const doc = nextDocId ? this.getDoctors().find(d => d.id === nextDocId) : undefined;
      list[idx] = {
        ...list[idx],
        ...data,
        location_nombre: loc?.nombre || list[idx].location_nombre,
        location_codigo: loc?.codigo || list[idx].location_codigo,
        location_color: loc?.color || list[idx].location_color,
        doctor_nombre: doc?.nombre || list[idx].doctor_nombre,
        doctor_especialidad: doc?.especialidad || list[idx].doctor_especialidad,
        doctor_foto: doc?.foto || list[idx].doctor_foto,
      };
      this.setItem(STORAGE_KEYS.PATIENTS, list);
      return list[idx];
    }
    throw new Error('Paciente no encontrado');
  }
  deletePatient(id: number): void {
    const list = this.getItem<Patient[]>(STORAGE_KEYS.PATIENTS, DEFAULT_PATIENTS).filter(p => p.id !== id);
    this.setItem(STORAGE_KEYS.PATIENTS, list);
  }

  // Antecedentes
  getAntecedentes(patientId: number): Antecedentes {
    const map = this.getItem<Record<number, Antecedentes>>(STORAGE_KEYS.ANTECEDENTES, {
      1: {
        patient_id: 1,
        generales: 'Alergias: Ninguna conocida. Grupo sanguíneo: O+. Cooperador en consulta.',
        patologicos: 'Sin antecedentes quirúrgicos ni hospitalizaciones.',
        heredo_familiares: 'Padre con ortodoncia previa. Sin enfermedades crónicas.',
        no_patologicos: 'Cepillado 2 veces al día con pasta fluorada infantil.',
        perinatales: 'Embarazo a término, parto eutócico sin complicaciones.',
        signos_vitales: 'TA: 95/60 mmHg | FC: 86 lpm | Temp: 36.5°C'
      }
    });
    return map[patientId] || { patient_id: patientId };
  }
  updateAntecedentes(patientId: number, data: Partial<Antecedentes>): void {
    const map = this.getItem<Record<number, Antecedentes>>(STORAGE_KEYS.ANTECEDENTES, {});
    map[patientId] = { ...(map[patientId] || { patient_id: patientId }), ...data, patient_id: patientId };
    this.setItem(STORAGE_KEYS.ANTECEDENTES, map);
  }

  // Presupuestos & Odontograma
  getPresupuestos(patientId: number): Presupuesto[] {
    return this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS)
      .filter(p => p.patient_id === patientId);
  }
  getPresupuesto(id: number): Presupuesto {
    const found = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS).find(p => p.id === id);
    if (!found) throw new Error('Presupuesto no encontrado');
    return found;
  }
  createPresupuesto(patientId: number, data: {
    folio?: string;
    fecha?: string;
    titulo?: string;
    observaciones?: string;
    total: number;
    descuento?: number;
    estado?: string;
    tipo_denticion: 'adulto' | 'pediatrico' | 'mixto';
    items: PresupuestoItem[];
    odontograma_data: OdontogramState;
  }): { id: number; folio: string; success: boolean } {
    const list = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS);
    const id = Date.now();
    const folio = data.folio || `PRES-${new Date().getFullYear()}-${String(id).slice(-4)}`;
    const items = (data.items || []).map((it, idx) => ({ ...it, id: it.id || id + idx + 1, presupuesto_id: id }));
    const created: Presupuesto = {
      id,
      patient_id: patientId,
      folio,
      fecha: data.fecha || new Date().toISOString().split('T')[0],
      titulo: data.titulo || 'Plan de Tratamiento Dental',
      observaciones: data.observaciones || '',
      total: Number(data.total || 0),
      descuento: Number(data.descuento || 0),
      estado: (data.estado as Presupuesto['estado']) || 'Presupuestado',
      tipo_denticion: data.tipo_denticion || 'adulto',
      total_items: items.length,
      items,
      odontograma: {
        tipo_denticion: data.tipo_denticion || 'adulto',
        dientes: data.odontograma_data || {}
      }
    };
    list.unshift(created);
    this.setItem(STORAGE_KEYS.PRESUPUESTOS, list);
    return { id, folio, success: true };
  }
  updatePresupuesto(id: number, data: {
    titulo?: string;
    observaciones?: string;
    total: number;
    descuento?: number;
    estado?: string;
    tipo_denticion: 'adulto' | 'pediatrico' | 'mixto';
    items: PresupuestoItem[];
    odontograma_data: OdontogramState;
  }): void {
    const list = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS);
    const idx = list.findIndex(p => p.id === id);
    if (idx === -1) throw new Error('Presupuesto no encontrado');
    const items = (data.items || []).map((it, i) => ({ ...it, id: it.id || Date.now() + i, presupuesto_id: id }));
    list[idx] = {
      ...list[idx],
      titulo: data.titulo ?? list[idx].titulo,
      observaciones: data.observaciones ?? list[idx].observaciones,
      total: Number(data.total ?? list[idx].total),
      descuento: Number(data.descuento ?? list[idx].descuento),
      estado: (data.estado as Presupuesto['estado']) || list[idx].estado,
      tipo_denticion: data.tipo_denticion || list[idx].tipo_denticion,
      total_items: items.length,
      items,
      odontograma: {
        tipo_denticion: data.tipo_denticion || list[idx].tipo_denticion,
        dientes: data.odontograma_data || list[idx].odontograma?.dientes || {}
      }
    };
    this.setItem(STORAGE_KEYS.PRESUPUESTOS, list);
  }
  deletePresupuesto(id: number): void {
    const list = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS).filter(p => p.id !== id);
    this.setItem(STORAGE_KEYS.PRESUPUESTOS, list);
  }
  updateItemStatus(itemId: number, estado: 'Pendiente' | 'En proceso' | 'Realizado'): void {
    const list = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS);
    for (const p of list) {
      const item = p.items?.find(it => it.id === itemId);
      if (item) {
        item.estado = estado;
        break;
      }
    }
    this.setItem(STORAGE_KEYS.PRESUPUESTOS, list);
  }

  // Pagos
  getPagosSummary(patientId: number): PagosSummary {
    const presupuestos = this.getPresupuestos(patientId);
    const total = presupuestos.reduce((acc, p) => acc + Math.max(0, Number(p.total || 0) - Number(p.descuento || 0)), 0);
    const pagos = this.getItem<Pago[]>(STORAGE_KEYS.PAGOS, DEFAULT_PAGOS).filter(p => p.patient_id === patientId);
    const total_pagado = pagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);
    return {
      total,
      total_pagado,
      saldo: Math.max(0, total - total_pagado),
      pagos
    };
  }
  addPago(patientId: number, data: {
    presupuesto_id?: number | null;
    folio_pago?: string;
    fecha: string;
    monto: number;
    tipo_pago: string;
    notas?: string;
  }): void {
    const list = this.getItem<Pago[]>(STORAGE_KEYS.PAGOS, DEFAULT_PAGOS);
    const id = Date.now();
    list.unshift({
      id,
      patient_id: patientId,
      presupuesto_id: data.presupuesto_id || null,
      folio_pago: data.folio_pago || `PAG-${new Date().getFullYear()}-${String(id).slice(-4)}`,
      fecha: data.fecha || new Date().toISOString().split('T')[0],
      monto: Number(data.monto || 0),
      tipo_pago: data.tipo_pago || 'Efectivo',
      notas: data.notas || '',
      created_at: new Date().toISOString()
    });
    this.setItem(STORAGE_KEYS.PAGOS, list);
  }
  deletePago(id: number): void {
    const list = this.getItem<Pago[]>(STORAGE_KEYS.PAGOS, DEFAULT_PAGOS).filter(p => p.id !== id);
    this.setItem(STORAGE_KEYS.PAGOS, list);
  }

  // Dashboard Metrics
  getDashboard(locationId?: string | number): DashboardData {
    const allPatients = this.getPatients();
    const patients = this.getPatients(undefined, locationId);
    const allConsultas = this.getItem<Consulta[]>(STORAGE_KEYS.CONSULTAS, DEFAULT_CONSULTAS);
    const consultas = locationId && locationId !== 'all'
      ? allConsultas.filter(c => c.location_id === Number(locationId))
      : allConsultas;
    const productos = this.getProductos(locationId);
    const locations = this.getLocations();
    const allPresupuestos = this.getItem<Presupuesto[]>(STORAGE_KEYS.PRESUPUESTOS, DEFAULT_PRESUPUESTOS);
    const allPagos = this.getItem<Pago[]>(STORAGE_KEYS.PAGOS, DEFAULT_PAGOS);

    const scopedPatientIds = new Set(patients.map(p => p.id));
    const scopedPresupuestos = locationId && locationId !== 'all'
      ? allPresupuestos.filter(p => scopedPatientIds.has(p.patient_id))
      : allPresupuestos;
    const scopedPagos = locationId && locationId !== 'all'
      ? allPagos.filter(p => scopedPatientIds.has(p.patient_id))
      : allPagos;

    const totalPres = scopedPresupuestos.reduce((acc, p) => acc + Math.max(0, Number(p.total || 0) - Number(p.descuento || 0)), 0);
    const totalPag = scopedPagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);

    const citasHoy = consultas.filter(c => c.fecha === todayStr);
    const bajoStock = productos.filter(p => p.cantidad <= p.stock_minimo).length;

    return {
      isGlobal: !locationId || locationId === 'all',
      location_id: locationId || 'all',
      kpis: {
        total_pacientes: patients.length,
        pacientes_activos: patients.filter(p => p.activo).length,
        citas_hoy: citasHoy.length,
        en_atencion: citasHoy.filter(c => c.estado === 'En atención').length,
        en_espera: citasHoy.filter(c => c.estado === 'En espera' || c.estado === 'Programada').length,
        completadas: citasHoy.filter(c => c.estado === 'Completada').length,
        total_presupuestado: totalPres,
        total_pagado: totalPag,
        saldo_pendiente: Math.max(0, totalPres - totalPag),
        valor_inventario: productos.reduce((acc, p) => acc + (p.cantidad * p.costo), 0),
        total_skus: productos.length,
        productos_bajo_stock: bajoStock
      },
      citas_hoy: citasHoy,
      sedes_breakdown: locations.map(l => {
        const locPatientIds = new Set(allPatients.filter(p => p.location_id === l.id).map(p => p.id));
        const locPres = allPresupuestos.filter(p => locPatientIds.has(p.patient_id)).reduce((s, p) => s + Number(p.total || 0), 0);
        const locPag = allPagos.filter(p => locPatientIds.has(p.patient_id)).reduce((s, p) => s + Number(p.monto || 0), 0);
        const locProds = this.getProductos(l.id);
        return {
          id: l.id,
          nombre: l.nombre,
          codigo: l.codigo,
          color: l.color,
          direccion: l.direccion || '',
          telefono: l.telefono || '',
          pacientes_count: locPatientIds.size,
          citas_hoy_count: allConsultas.filter(c => c.fecha === todayStr && c.location_id === l.id).length,
          ingresos_presupuestados: locPres,
          ingresos_cobrados: locPag,
          valor_inventario: locProds.reduce((acc, pr) => acc + (pr.cantidad * pr.costo), 0),
          articulos_bajo_stock: locProds.filter(pr => pr.cantidad <= pr.stock_minimo).length
        };
      })
    };
  }

  // Tratamientos
  getTratamientos(): Tratamiento[] {
    return this.getItem(STORAGE_KEYS.TRATAMIENTOS, DEFAULT_TRATAMIENTOS);
  }
  createTratamiento(data: Partial<Tratamiento>): Tratamiento {
    const list = this.getTratamientos();
    const id = Date.now();
    const created: Tratamiento = {
      id,
      codigo: data.codigo || `TRAT-${String(id).slice(-3)}`,
      nombre: data.nombre || 'Nuevo Procedimiento',
      categoria: data.categoria || 'General',
      precio: Number(data.precio || 0),
      color_sugerido: data.color_sugerido || '#00b4d8'
    };
    list.push(created);
    this.setItem(STORAGE_KEYS.TRATAMIENTOS, list);
    return created;
  }
  updateTratamiento(id: number, data: Partial<Tratamiento>): Tratamiento {
    const list = this.getTratamientos();
    const idx = list.findIndex(t => t.id === id);
    if (idx === -1) throw new Error('Procedimiento no encontrado');
    list[idx] = { ...list[idx], ...data };
    this.setItem(STORAGE_KEYS.TRATAMIENTOS, list);
    return list[idx];
  }
  deleteTratamiento(id: number): void {
    const list = this.getTratamientos().filter(t => t.id !== id);
    this.setItem(STORAGE_KEYS.TRATAMIENTOS, list);
  }

  // Consentimientos
  getConsentimientos(patientId: number): Consentimiento[] {
    return this.getItem<Consentimiento[]>(STORAGE_KEYS.CONSENTIMIENTOS, [])
      .filter(c => c.patient_id === patientId);
  }
  createConsentimiento(patientId: number, data: Partial<Consentimiento>): void {
    const list = this.getItem<Consentimiento[]>(STORAGE_KEYS.CONSENTIMIENTOS, []);
    const id = Date.now();
    list.unshift({
      id,
      patient_id: patientId,
      folio: data.folio || `CONS-${new Date().getFullYear()}-${String(id).slice(-4)}`,
      fecha: data.fecha || new Date().toISOString().split('T')[0],
      categoria: data.categoria || 'Consentimiento Informado Odontológico',
      detalles: data.detalles || '',
      firmado: data.firmado ?? 1
    });
    this.setItem(STORAGE_KEYS.CONSENTIMIENTOS, list);
  }

  // Consultas
  getConsultas(patientId?: number, locationId?: string | number): Consulta[] {
    let list = this.getItem<Consulta[]>(STORAGE_KEYS.CONSULTAS, DEFAULT_CONSULTAS);
    if (patientId) list = list.filter(c => c.patient_id === patientId);
    if (locationId && locationId !== 'all') list = list.filter(c => c.location_id === Number(locationId));
    return list;
  }
  createConsulta(data: Partial<Consulta>): Consulta {
    const list = this.getItem<Consulta[]>(STORAGE_KEYS.CONSULTAS, DEFAULT_CONSULTAS);
    const patient = data.patient_id ? this.getPatient(Number(data.patient_id)) : undefined;
    const locId = data.location_id || patient?.location_id || 1;
    const loc = this.getLocations().find(l => l.id === Number(locId));
    const newC: Consulta = {
      id: Date.now(),
      patient_id: Number(data.patient_id || 1),
      paciente_nombre: data.paciente_nombre || patient?.nombre || 'Paciente',
      paciente_expediente: data.paciente_expediente || patient?.expediente || '',
      paciente_foto: patient?.foto,
      paciente_celular: patient?.celular,
      paciente_telefono: patient?.telefono,
      fecha: data.fecha || todayStr,
      hora_inicio: data.hora_inicio || '11:00',
      hora_fin: data.hora_fin || '11:45',
      duracion_minutos: data.duracion_minutos || 45,
      motivo: data.motivo || 'Consulta general',
      diagnostico: data.diagnostico || '',
      tratamiento_realizado: data.tratamiento_realizado || '',
      doctor: data.doctor || 'Dra. Rebeca Aguilar',
      sillon: data.sillon || 'Sillón 1',
      estado: data.estado || 'Programada',
      location_id: Number(locId),
      location_nombre: loc?.nombre,
      location_codigo: loc?.codigo,
      location_color: loc?.color,
      notas: data.notas || '',
      created_at: new Date().toISOString()
    };
    list.unshift(newC);
    this.setItem(STORAGE_KEYS.CONSULTAS, list);
    return newC;
  }
  updateConsulta(id: number, data: Partial<Consulta>): void {
    const list = this.getItem<Consulta[]>(STORAGE_KEYS.CONSULTAS, DEFAULT_CONSULTAS);
    const idx = list.findIndex(c => c.id === id);
    if (idx === -1) throw new Error('Cita no encontrada');
    list[idx] = { ...list[idx], ...data };
    this.setItem(STORAGE_KEYS.CONSULTAS, list);
  }
  deleteConsulta(id: number): void {
    const list = this.getItem<Consulta[]>(STORAGE_KEYS.CONSULTAS, DEFAULT_CONSULTAS).filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.CONSULTAS, list);
  }

  // Recetas Médicas
  getRecetas(locationId?: string | number): RecetaMedica[] {
    let list = this.getItem<RecetaMedica[]>(STORAGE_KEYS.RECETAS, DEFAULT_RECETAS);
    if (locationId && locationId !== 'all') {
      list = list.filter(r => r.location_id === Number(locationId));
    }
    return list;
  }
  getPatientRecetas(patientId: number): RecetaMedica[] {
    return this.getRecetas().filter(r => r.patient_id === patientId);
  }
  getReceta(id: number): RecetaMedica {
    const found = this.getRecetas().find(r => r.id === id);
    if (!found) throw new Error('Receta no encontrada');
    return found;
  }
  createReceta(patientId: number, data: Partial<RecetaMedica>): RecetaMedica {
    const list = this.getRecetas();
    const id = Date.now();
    const patient = this.getPatient(patientId);
    const loc = this.getLocations().find(l => l.id === Number(data.location_id || patient?.location_id || 1));
    const created: RecetaMedica = {
      id,
      patient_id: patientId,
      folio: data.folio || `REC-${new Date().getFullYear()}-${String(id).slice(-4)}`,
      fecha: data.fecha || new Date().toISOString().split('T')[0],
      doctor: data.doctor || 'Dra. Rebeca Aguilar',
      cedula: data.cedula || 'CED. PROF. 8745192',
      diagnostico: data.diagnostico || '',
      peso: data.peso || '',
      talla: data.talla || '',
      temperatura: data.temperatura || '',
      alergias: data.alergias || '',
      medicamentos: data.medicamentos || [],
      indicaciones_generales: data.indicaciones_generales || '',
      location_id: Number(data.location_id || patient?.location_id || 1),
      estatus: 'ACTIVA',
      paciente_nombre: patient?.nombre,
      paciente_expediente: patient?.expediente,
      fecha_nacimiento: patient?.fecha_nacimiento,
      paciente_telefono: patient?.celular || patient?.telefono,
      sucursal_nombre: loc?.nombre,
      sucursal_direccion: loc?.direccion,
      sucursal_telefono: loc?.telefono,
      sucursal_color: loc?.color,
      created_at: new Date().toISOString()
    };
    list.unshift(created);
    this.setItem(STORAGE_KEYS.RECETAS, list);
    return created;
  }
  deleteReceta(id: number, motivo?: string): RecetaMedica {
    const list = this.getRecetas();
    const idx = list.findIndex(r => r.id === id);
    if (idx === -1) throw new Error('Receta no encontrada');
    list[idx] = {
      ...list[idx],
      estatus: 'ANULADA',
      motivo_anulacion: motivo || 'Anulada por el médico prescriptor',
      anulada_en: new Date().toISOString()
    };
    this.setItem(STORAGE_KEYS.RECETAS, list);
    return list[idx];
  }

  // Notas de Evolución Clínica
  getPatientNotas(patientId: number): NotaEvolucion[] {
    const key = `kk_demo_notas_${patientId}`;
    const defaultVal = patientId === 1 ? DEFAULT_SEED_NOTAS_P1 : [];
    return this.getItem<NotaEvolucion[]>(key, defaultVal);
  }
  createPatientNota(patientId: number, payload: Partial<NotaEvolucion> & { sellar_inmediatamente?: boolean }): NotaEvolucion {
    const notas = this.getPatientNotas(patientId);
    const id = Date.now();
    const loc = this.getLocations().find(l => l.id === Number(payload.location_id || 1));
    const sellar = Boolean(payload.sellar_inmediatamente);
    const created: NotaEvolucion = {
      id,
      patient_id: patientId,
      doctor_id: payload.doctor_id ?? 1,
      doctor_nombre: payload.doctor_nombre || 'Dra. Rebeca Aguilar',
      doctor_cedula: payload.doctor_cedula || 'CED. PROF. 8745192',
      location_id: Number(payload.location_id || 1),
      sucursal_nombre: loc?.nombre || 'Matriz',
      fecha: payload.fecha || new Date().toISOString().split('T')[0],
      motivo_atencion: payload.motivo_atencion || '',
      exploracion_clinica: payload.exploracion_clinica || '',
      diagnostico: payload.diagnostico || '',
      nota: payload.nota || '',
      plan_tratamiento: payload.plan_tratamiento || '',
      signos_vitales: payload.signos_vitales || '',
      presupuesto_id: payload.presupuesto_id || null,
      adjuntos: payload.adjuntos || [],
      estatus: 'ACTIVA',
      sellada: sellar ? 1 : 0,
      sellada_en: sellar ? new Date().toISOString() : null,
      hash_integridad: sellar ? `DEMO-SHA256-${String(id).slice(-6)}` : undefined,
      created_at: new Date().toISOString()
    };
    notas.unshift(created);
    this.setItem(`kk_demo_notas_${patientId}`, notas);
    return created;
  }
  private findNotaLocation(id: number): { key: string; notas: NotaEvolucion[]; idx: number } {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('kk_demo_notas_')) {
        const notas = this.getItem<NotaEvolucion[]>(k, []);
        const idx = notas.findIndex(n => n.id === id);
        if (idx !== -1) return { key: k, notas, idx };
      }
    }
    throw new Error('Nota clínica no encontrada');
  }
  updateNota(id: number, payload: Partial<NotaEvolucion>): NotaEvolucion {
    const { key, notas, idx } = this.findNotaLocation(id);
    notas[idx] = { ...notas[idx], ...payload, updated_at: new Date().toISOString() };
    this.setItem(key, notas);
    return notas[idx];
  }
  sellarNota(id: number): NotaEvolucion {
    const { key, notas, idx } = this.findNotaLocation(id);
    notas[idx] = {
      ...notas[idx],
      sellada: 1,
      sellada_en: new Date().toISOString(),
      hash_integridad: `DEMO-SHA256-${String(id).slice(-6)}`
    };
    this.setItem(key, notas);
    return notas[idx];
  }
  anularNota(id: number, motivo: string): NotaEvolucion {
    const { key, notas, idx } = this.findNotaLocation(id);
    notas[idx] = {
      ...notas[idx],
      estatus: 'ANULADA',
      motivo_anulacion: motivo,
      anulada_en: new Date().toISOString()
    };
    this.setItem(key, notas);
    return notas[idx];
  }

  // Catálogo CIE-10 Odontológico & Diagnósticos (NOM-004 / NOM-024)
  searchCie10(q?: string, limit = 150): CatalogoCie10[] {
    let rows = DEFAULT_CIE10_CATALOGO.filter((r) => Boolean(r.activo));
    if (q && q.trim()) {
      const qNorm = normalizeCie10Search(q);
      const qNoDot = qNorm.replace(/\./g, '');
      rows = rows.filter((r) => {
        const cNorm = normalizeCie10Search(r.codigo);
        const cNoDot = cNorm.replace(/\./g, '');
        return (
          cNorm.includes(qNorm) ||
          cNoDot.includes(qNoDot) ||
          normalizeCie10Search(r.descripcion).includes(qNorm) ||
          normalizeCie10Search(r.categoria).includes(qNorm)
        );
      });
    }
    return rows.slice(0, limit);
  }

  getPatientDiagnosticos(patientId: number): PacienteDiagnostico[] {
    const key = `kk_demo_diagnosticos_${patientId}`;
    const defaultVal = patientId === 1 ? DEFAULT_SEED_DIAGNOSTICOS_P1 : [];
    const list = this.getItem<PacienteDiagnostico[]>(key, defaultVal);
    return [...list].sort((a, b) => {
      if (a.fecha_registro !== b.fecha_registro) {
        return a.fecha_registro < b.fecha_registro ? 1 : -1;
      }
      return b.id - a.id;
    });
  }

  createPatientDiagnostico(
    patientId: number,
    payload: {
      catalogo_cie10_id?: number;
      codigo?: string;
      organo_dentario_fdi?: string | null;
      notas_clinicas: string;
      tipo_diagnostico: string;
      fecha_registro?: string;
      odontologo_id?: number | null;
      odontologo_nombre?: string;
    }
  ): PacienteDiagnostico {
    const patient = this.getPatients().find((p) => p.id === patientId);
    if (!patient) throw new Error('Paciente no encontrado.');

    const cie10 = payload.catalogo_cie10_id
      ? DEFAULT_CIE10_CATALOGO.find((c) => c.id === Number(payload.catalogo_cie10_id))
      : DEFAULT_CIE10_CATALOGO.find((c) => c.codigo.toUpperCase() === String(payload.codigo || '').trim().toUpperCase());
    if (!cie10) throw new Error('Debes seleccionar un diagnóstico válido del catálogo oficial CIE-10.');

    const tipo = String(payload.tipo_diagnostico || 'Presuntivo').trim();
    if (tipo !== 'Presuntivo' && tipo !== 'Definitivo') {
      throw new Error('El tipo de diagnóstico debe ser Presuntivo o Definitivo.');
    }

    const notas = String(payload.notas_clinicas || '').trim();
    if (notas.length < 3) {
      throw new Error('La descripción clínica / evolución es obligatoria conforme a la NOM-024.');
    }

    const fdi = payload.organo_dentario_fdi ? String(payload.organo_dentario_fdi).trim() : '';
    if (fdi && !VALID_FDI_SET.has(fdi)) {
      throw new Error(`Órgano dentario FDI inválido ("${fdi}").`);
    }

    const compat = validarCompatibilidadCie10Frontend(cie10, patient);
    if (!compat.valid) {
      throw new Error(compat.errors.join(' '));
    }

    const nowIso = new Date().toISOString();
    const list = this.getPatientDiagnosticos(patientId);
    const created: PacienteDiagnostico = {
      id: Date.now(),
      paciente_id: patientId,
      catalogo_cie10_id: cie10.id,
      codigo: cie10.codigo,
      descripcion: cie10.descripcion,
      categoria: cie10.categoria,
      sexo_aplicable: cie10.sexo_aplicable,
      edad_minima: cie10.edad_minima,
      edad_maxima: cie10.edad_maxima,
      edad_minima_meses: cie10.edad_minima_meses,
      organo_dentario_fdi: fdi || null,
      notas_clinicas: notas,
      tipo_diagnostico: tipo,
      fecha_registro: payload.fecha_registro || nowIso.split('T')[0],
      odontologo_id: payload.odontologo_id ?? 1,
      odontologo_nombre: payload.odontologo_nombre || 'Dra. Rebeca Aguilar',
      created_at: nowIso,
      updated_at: nowIso,
    };
    list.unshift(created);
    this.setItem(`kk_demo_diagnosticos_${patientId}`, list);
    return created;
  }

  private findDiagnosticoLocation(id: number): { key: string; list: PacienteDiagnostico[]; idx: number } {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('kk_demo_diagnosticos_')) {
        const list = this.getItem<PacienteDiagnostico[]>(k, []);
        const idx = list.findIndex((d) => d.id === id);
        if (idx !== -1) return { key: k, list, idx };
      }
    }
    throw new Error('Diagnóstico no encontrado.');
  }

  updateDiagnostico(
    id: number,
    payload: Partial<{
      catalogo_cie10_id: number;
      codigo: string;
      organo_dentario_fdi: string | null;
      notas_clinicas: string;
      tipo_diagnostico: string;
      fecha_registro: string;
    }>
  ): PacienteDiagnostico {
    const { key, list, idx } = this.findDiagnosticoLocation(id);
    const existing = list[idx];
    const patient = this.getPatients().find((p) => p.id === existing.paciente_id);
    if (!patient) throw new Error('Paciente no encontrado.');

    const nextCie10 = payload.catalogo_cie10_id !== undefined
      ? DEFAULT_CIE10_CATALOGO.find((c) => c.id === Number(payload.catalogo_cie10_id))
      : payload.codigo
        ? DEFAULT_CIE10_CATALOGO.find((c) => c.codigo.toUpperCase() === String(payload.codigo).trim().toUpperCase())
        : DEFAULT_CIE10_CATALOGO.find((c) => c.id === existing.catalogo_cie10_id);
    if (!nextCie10) throw new Error('Código CIE-10 inválido o inactivo.');

    const nextTipo = payload.tipo_diagnostico !== undefined ? String(payload.tipo_diagnostico).trim() : existing.tipo_diagnostico;
    if (nextTipo !== 'Presuntivo' && nextTipo !== 'Definitivo') {
      throw new Error('El tipo de diagnóstico debe ser Presuntivo o Definitivo.');
    }

    const nextNotas = payload.notas_clinicas !== undefined ? String(payload.notas_clinicas).trim() : existing.notas_clinicas;
    if (nextNotas.length < 3) {
      throw new Error('La descripción clínica / evolución es obligatoria conforme a la NOM-024.');
    }

    let nextFdi = existing.organo_dentario_fdi ?? null;
    if (payload.organo_dentario_fdi !== undefined) {
      const fdiTrim = payload.organo_dentario_fdi ? String(payload.organo_dentario_fdi).trim() : '';
      if (fdiTrim && !VALID_FDI_SET.has(fdiTrim)) {
        throw new Error(`Órgano dentario FDI inválido ("${fdiTrim}").`);
      }
      nextFdi = fdiTrim || null;
    }

    const compat = validarCompatibilidadCie10Frontend(nextCie10, patient);
    if (!compat.valid) {
      throw new Error(compat.errors.join(' '));
    }

    list[idx] = {
      ...existing,
      catalogo_cie10_id: nextCie10.id,
      codigo: nextCie10.codigo,
      descripcion: nextCie10.descripcion,
      categoria: nextCie10.categoria,
      sexo_aplicable: nextCie10.sexo_aplicable,
      edad_minima: nextCie10.edad_minima,
      edad_maxima: nextCie10.edad_maxima,
      edad_minima_meses: nextCie10.edad_minima_meses,
      organo_dentario_fdi: nextFdi,
      notas_clinicas: nextNotas,
      tipo_diagnostico: nextTipo,
      fecha_registro: payload.fecha_registro !== undefined ? payload.fecha_registro : existing.fecha_registro,
      updated_at: new Date().toISOString(),
    };
    this.setItem(key, list);
    return list[idx];
  }

  deleteDiagnostico(id: number): { success: boolean; id: number } {
    const { key, list, idx } = this.findDiagnosticoLocation(id);
    list.splice(idx, 1);
    this.setItem(key, list);
    return { success: true, id };
  }

  // Productos & Inventarios
  getProductos(locationId?: string | number): Producto[] {
    let list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS);
    if (locationId && locationId !== 'all') {
      list = list.filter(p => p.location_id === Number(locationId));
    }
    return list;
  }
  createProducto(data: Partial<Producto>): Producto {
    const list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS);
    const id = Date.now();
    const loc = this.getLocations().find(l => l.id === Number(data.location_id || 1));
    const precio = Number(data.precio || 0);
    const costo = Number(data.costo || 0);
    const iva = Number((precio * 0.16).toFixed(2));
    const created: Producto = {
      id,
      codigo: data.codigo || `SKU-${String(id).slice(-4)}`,
      nombre: data.nombre || 'Nuevo Insumo',
      marca: data.marca || '',
      cantidad: Number(data.cantidad || 0),
      stock_minimo: Number(data.stock_minimo || 5),
      categoria: data.categoria || 'General',
      proveedor: data.proveedor || '',
      ubicacion: data.ubicacion || '',
      location_id: Number(data.location_id || 1),
      location_nombre: loc?.nombre || 'Matriz',
      costo,
      utilidad: precio - costo,
      precio,
      iva,
      precio_sin_iva: precio,
      precio_con_iva: Number((precio + iva).toFixed(2)),
      alerta_bajo_stock: Number(data.cantidad || 0) <= Number(data.stock_minimo || 5)
    };
    list.unshift(created);
    this.setItem(STORAGE_KEYS.PRODUCTOS, list);
    return created;
  }
  updateProducto(id: number, data: Partial<Producto>): void {
    const list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS);
    const idx = list.findIndex(p => p.id === id);
    if (idx !== -1) {
      const updated = { ...list[idx], ...data };
      updated.alerta_bajo_stock = updated.cantidad <= updated.stock_minimo;
      list[idx] = updated;
      this.setItem(STORAGE_KEYS.PRODUCTOS, list);
    }
  }
  deleteProducto(id: number): void {
    const list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS).filter(p => p.id !== id);
    this.setItem(STORAGE_KEYS.PRODUCTOS, list);
  }
  ajustarStock(productoId: number, data: { cantidad_ajuste: number; tipo: 'Entrada' | 'Salida' | 'Ajuste'; motivo: string; usuario?: string; location_id?: number }): { success: boolean; nuevaCantidad: number; location_id?: number } {
    const list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS);
    const idx = list.findIndex(p => p.id === productoId);
    if (idx === -1) throw new Error('Producto no encontrado');
    const delta = data.tipo === 'Salida' ? -Math.abs(data.cantidad_ajuste) : data.tipo === 'Entrada' ? Math.abs(data.cantidad_ajuste) : data.cantidad_ajuste;
    const nuevaCantidad = data.tipo === 'Ajuste' ? Math.max(0, data.cantidad_ajuste) : Math.max(0, list[idx].cantidad + delta);
    list[idx].cantidad = nuevaCantidad;
    list[idx].alerta_bajo_stock = nuevaCantidad <= list[idx].stock_minimo;
    this.setItem(STORAGE_KEYS.PRODUCTOS, list);

    const movs = this.getMovimientosInventario();
    movs.unshift({
      id: Date.now(),
      producto_id: productoId,
      producto_nombre: list[idx].nombre,
      producto_codigo: list[idx].codigo,
      tipo: data.tipo,
      cantidad: data.cantidad_ajuste,
      motivo: data.motivo,
      usuario: data.usuario || 'Demo Usuario',
      location_id: data.location_id || list[idx].location_id,
      fecha: new Date().toISOString()
    });
    this.setItem(STORAGE_KEYS.MOVIMIENTOS, movs);
    return { success: true, nuevaCantidad, location_id: data.location_id || list[idx].location_id };
  }
  traspasarStock(productoId: number, data: { origen_location_id: number; destino_location_id: number; cantidad: number; motivo?: string; usuario?: string }) {
    const list = this.getItem<Producto[]>(STORAGE_KEYS.PRODUCTOS, DEFAULT_PRODUCTOS);
    const idx = list.findIndex(p => p.id === productoId);
    if (idx === -1) throw new Error('Producto no encontrado');
    const nuevoOrigen = Math.max(0, list[idx].cantidad - data.cantidad);
    list[idx].cantidad = nuevoOrigen;
    this.setItem(STORAGE_KEYS.PRODUCTOS, list);

    const movs = this.getMovimientosInventario();
    movs.unshift({
      id: Date.now(),
      producto_id: productoId,
      producto_nombre: list[idx].nombre,
      producto_codigo: list[idx].codigo,
      tipo: 'Traspaso',
      cantidad: data.cantidad,
      motivo: data.motivo || 'Traspaso entre sucursales (Demo)',
      usuario: data.usuario || 'Demo Usuario',
      location_id: data.origen_location_id,
      destino_location_id: data.destino_location_id,
      fecha: new Date().toISOString()
    });
    this.setItem(STORAGE_KEYS.MOVIMIENTOS, movs);
    return {
      success: true,
      producto_id: productoId,
      origen_location_id: data.origen_location_id,
      destino_location_id: data.destino_location_id,
      cantidad_transferida: data.cantidad,
      nuevo_stock_origen: nuevoOrigen
    };
  }
  getMovimientosInventario(locationId?: string | number): MovimientoInventario[] {
    let list = this.getItem<MovimientoInventario[]>(STORAGE_KEYS.MOVIMIENTOS, []);
    if (locationId && locationId !== 'all') {
      list = list.filter(m => m.location_id === Number(locationId) || m.destino_location_id === Number(locationId));
    }
    return list;
  }

  // Doctors
  getDoctors(locationId?: string | number): Doctor[] {
    let list = this.getItem<Doctor[]>(STORAGE_KEYS.DOCTORS, DEFAULT_DOCTORS);
    if (locationId && locationId !== 'all') {
      list = list.filter(d => d.location_id === Number(locationId));
    }
    return list;
  }
  createDoctor(doc: Partial<Doctor>): Doctor {
    const list = this.getItem<Doctor[]>(STORAGE_KEYS.DOCTORS, DEFAULT_DOCTORS);
    const created: Doctor = {
      id: Date.now(),
      nombre: doc.nombre || 'Nuevo Especialista',
      especialidad: doc.especialidad || 'Odontología General',
      sillon: doc.sillon || 'Sillón 1',
      cedula: doc.cedula || '',
      telefono: doc.telefono || '',
      whatsapp: doc.whatsapp || '',
      email: doc.email || '',
      location_id: doc.location_id || 1,
      tarifa: doc.tarifa || '$600',
      horario: doc.horario || 'Lunes a Viernes · 09:00 - 18:00',
      foto: doc.foto || 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300',
      activo: 1
    };
    list.push(created);
    this.setItem(STORAGE_KEYS.DOCTORS, list);
    return created;
  }
  updateDoctor(id: number, doc: Partial<Doctor>): Doctor {
    const list = this.getItem<Doctor[]>(STORAGE_KEYS.DOCTORS, DEFAULT_DOCTORS);
    const idx = list.findIndex(d => d.id === id);
    if (idx === -1) throw new Error('Médico no encontrado');
    list[idx] = { ...list[idx], ...doc };
    this.setItem(STORAGE_KEYS.DOCTORS, list);
    return list[idx];
  }
  deleteDoctor(id: number): void {
    const list = this.getItem<Doctor[]>(STORAGE_KEYS.DOCTORS, DEFAULT_DOCTORS).filter(d => d.id !== id);
    this.setItem(STORAGE_KEYS.DOCTORS, list);
  }

  // Usuarios
  getUsuarios(): UserAccount[] {
    return this.getItem<UserAccount[]>(STORAGE_KEYS.USUARIOS, DEFAULT_USUARIOS);
  }
  createUsuario(data: Partial<UserAccount>): UserAccount {
    const list = this.getUsuarios();
    const created: UserAccount = {
      id: Date.now(),
      username: data.username || `user${Date.now().toString().slice(-4)}`,
      nombre: data.nombre || 'Nuevo Usuario',
      email: data.email || '',
      rol: data.rol || 'recepcion',
      doctor_id: data.doctor_id ?? null,
      location_id: data.location_id || 1,
      activo: 1
    };
    list.push(created);
    this.setItem(STORAGE_KEYS.USUARIOS, list);
    return created;
  }
  updateUsuario(id: number, data: Partial<UserAccount>): UserAccount {
    const list = this.getUsuarios();
    const idx = list.findIndex(u => u.id === id);
    if (idx === -1) throw new Error('Usuario no encontrado');
    list[idx] = { ...list[idx], ...data };
    this.setItem(STORAGE_KEYS.USUARIOS, list);
    return list[idx];
  }
  deleteUsuario(id: number): void {
    const list = this.getUsuarios().filter(u => u.id !== id);
    this.setItem(STORAGE_KEYS.USUARIOS, list);
  }

  // Licencia
  getLicencia(): LicenciaStatus {
    const lic = this.getItem(STORAGE_KEYS.LICENCIA, DEFAULT_LICENCIA);
    return {
      ...lic,
      version_instalada: APP_VERSION,
    };
  }
  updateLicencia(data: Partial<LicenciaStatus>): LicenciaStatus {
    const curr = this.getLicencia();
    const updated = { ...curr, ...data };
    this.setItem(STORAGE_KEYS.LICENCIA, updated);
    return updated;
  }
}

export const mockStorage = new LocalStorageMockDB();
