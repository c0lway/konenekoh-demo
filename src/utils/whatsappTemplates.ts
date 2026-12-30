import type { ClinicaConfig } from '../types';

export type WhatsAppTemplateKey =
  | 'whatsapp_tpl_saludo'
  | 'whatsapp_tpl_cita_recordatorio'
  | 'whatsapp_tpl_cita_confirmacion'
  | 'whatsapp_tpl_presupuesto';

export const DEFAULT_WHATSAPP_TEMPLATES: Record<WhatsAppTemplateKey, string> = {
  whatsapp_tpl_saludo: 'Hola {paciente}, le saludamos de {clinica}.',
  whatsapp_tpl_cita_recordatorio:
    'Hola {paciente}, le recordamos su cita hoy en {clinica} a las {hora} hrs con {doctor}.',
  whatsapp_tpl_cita_confirmacion:
    'Hola {paciente}, le confirmamos su cita en {clinica} el {fecha} a las {hora} hrs con {doctor}.',
  whatsapp_tpl_presupuesto:
    'Hola {paciente}, le compartimos su presupuesto {folio} de {clinica} por un total de ${total} MXN.\n\n{detalle}\nPara dudas o agendar su cita, contáctenos al {telefono}.',
};

export interface WhatsAppTemplateMeta {
  key: WhatsAppTemplateKey;
  title: string;
  subtitle: string;
  whereUsed: string;
  placeholders: string[];
  sampleVars: Record<string, string>;
}

export const WHATSAPP_TEMPLATE_DEFINITIONS: WhatsAppTemplateMeta[] = [
  {
    key: 'whatsapp_tpl_saludo',
    title: 'Contacto Directo / Saludo al Paciente',
    subtitle: 'Mensaje rápido al abrir el chat desde el expediente del paciente o Datos Generales.',
    whereUsed: 'Ficha superior del paciente y pestaña Datos Generales',
    placeholders: ['{paciente}', '{clinica}', '{telefono}', '{expediente}'],
    sampleVars: {
      paciente: 'Mateo García Torres',
      clinica: 'KoneneKoh SmileMaker',
      telefono: '55 6969 3576',
      expediente: 'EXP-001-POL',
    },
  },
  {
    key: 'whatsapp_tpl_cita_recordatorio',
    title: 'Recordatorio de Cita del Día',
    subtitle: 'Enviado desde las tarjetas de Consultas y Citas de hoy para confirmar asistencia.',
    whereUsed: 'Agenda / Tarjetas de citas del día',
    placeholders: ['{paciente}', '{clinica}', '{fecha}', '{hora}', '{doctor}', '{telefono}'],
    sampleVars: {
      paciente: 'Sofía Hernández',
      clinica: 'KoneneKoh SmileMaker',
      fecha: '30/12/2026',
      hora: '10:30',
      doctor: 'Dra. Rebeca Aguilar',
      telefono: '55 6969 3576',
    },
  },
  {
    key: 'whatsapp_tpl_cita_confirmacion',
    title: 'Confirmación de Cita Programada',
    subtitle: 'Enviado desde el listado o calendario general de citas agendadas.',
    whereUsed: 'Tabla y calendario de Calendario & Citas',
    placeholders: ['{paciente}', '{clinica}', '{fecha}', '{hora}', '{doctor}', '{telefono}'],
    sampleVars: {
      paciente: 'Carlos Méndez Ruiz',
      clinica: 'KoneneKoh SmileMaker',
      fecha: '02/01/2027',
      hora: '16:00',
      doctor: 'Dr. Carlos Ramos',
      telefono: '55 6969 3576',
    },
  },
  {
    key: 'whatsapp_tpl_presupuesto',
    title: 'Envío de Presupuesto Odontológico',
    subtitle: 'Compartido desde Presupuestos, detalle del plan de tratamiento y vista PDF.',
    whereUsed: 'Módulo de Presupuestos y Modal de Impresión',
    placeholders: ['{paciente}', '{expediente}', '{clinica}', '{folio}', '{total}', '{detalle}', '{telefono}'],
    sampleVars: {
      paciente: 'Elena Ramos',
      expediente: 'EXP-004-PED',
      clinica: 'KoneneKoh SmileMaker',
      folio: 'PRE-2026-014',
      total: '3,450.00',
      detalle: '1. [Pieza #16] Resina Estética Oclusal - $950.00\n2. Limpieza Dental + Flúor - $650.00',
      telefono: '55 6969 3576',
    },
  },
];

export interface WhatsAppRenderContext {
  paciente?: string;
  expediente?: string;
  clinica?: string;
  fecha?: string;
  hora?: string;
  doctor?: string;
  folio?: string;
  total?: string;
  telefono?: string;
  detalle?: string;
}

/**
 * Renderiza una plantilla de WhatsApp sustituyendo variables tipo {paciente}, {clinica}, etc.
 */
export function renderWhatsAppTemplate(
  customTemplate: string | undefined | null,
  fallbackKey: WhatsAppTemplateKey,
  vars: WhatsAppRenderContext
): string {
  const raw = (customTemplate && customTemplate.trim()) ? customTemplate : DEFAULT_WHATSAPP_TEMPLATES[fallbackKey];
  const map: Record<string, string> = {
    paciente: vars.paciente || 'Paciente',
    expediente: vars.expediente || '',
    clinica: vars.clinica || 'KoneneKoh SmileMaker',
    fecha: vars.fecha || '',
    hora: vars.hora || '',
    doctor: vars.doctor || 'su especialista',
    folio: vars.folio || '',
    total: vars.total || '0.00',
    telefono: vars.telefono || '',
    detalle: vars.detalle || '',
  };

  let rendered = raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    const k = String(key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : match;
  });

  // Limpiar saltos de línea excesivos si {detalle} viene vacío
  rendered = rendered.replace(/\n{3,}/g, '\n\n').trim();
  return rendered;
}

export function getEffectiveTemplate(
  config: Partial<ClinicaConfig> | null | undefined,
  key: WhatsAppTemplateKey
): string {
  const val = config?.[key];
  return (typeof val === 'string' && val.trim()) ? val : DEFAULT_WHATSAPP_TEMPLATES[key];
}

export function buildWhatsAppUrl(phoneRaw: string | undefined | null, message: string): string | null {
  const digits = String(phoneRaw || '').replace(/\D/g, '');
  if (!digits) return null;
  const formattedPhone = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}
