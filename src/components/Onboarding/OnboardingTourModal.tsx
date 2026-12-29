import React, { useState } from 'react';
import {
  Sparkles, ChevronRight, ChevronLeft, X, CheckCircle2,
  Stethoscope, Clipboard, Calendar, Wallet, Pill, FileText,
  ShieldCheck, UserCheck, BookOpen
} from 'lucide-react';
import { UserAccount } from '../../types';

interface OnboardingTourModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  onNavigateSection?: (section: 'dashboard' | 'consultas' | 'pacientes' | 'productos' | 'tratamientos') => void;
  onSelectGuidePatient?: () => void;
}

interface TourStep {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  badge: string;
  description: string;
  highlights: string[];
  tip: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const OnboardingTourModal: React.FC<OnboardingTourModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onNavigateSection,
  onSelectGuidePatient,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  if (!isOpen) return null;

  const isAssistant = currentUser.rol === 'recepcion';

  const doctorAdminSteps: TourStep[] = [
    {
      title: '¡Bienvenido a KoneneKoh Smile Maker!',
      subtitle: 'Guía rápida de tu estación clínica odontológica',
      icon: <Sparkles size={24} className="text-cyan-500" />,
      badge: 'Paso 1 • Inicio',
      description:
        'Este recorrido te mostrará las herramientas principales para atender pacientes, documentar bajo normativa NOM-004 y administrar tu clínica. Puedes volver a abrir esta guía en cualquier momento desde el botón "Guía" en la barra superior.',
      highlights: [
        'Panel izquierdo: Navega entre Dashboard, Agenda, Expedientes, Inventario y Catálogos.',
        'Columna central: Lista rápida de pacientes con filtros por sucursal, médico y edad.',
        'Área principal: Ficha integral del paciente seleccionado con 6 pestañas clínicas.',
      ],
      tip: 'Si tienes dudas sobre cómo llenar un expediente completo, hemos creado un "Paciente de Prueba (Guía Médica)" listo para consultar.',
      actionLabel: onSelectGuidePatient ? 'Abrir Paciente de Prueba' : undefined,
      onAction: onSelectGuidePatient
        ? () => {
            onSelectGuidePatient();
            onClose();
          }
        : undefined,
    },
    {
      title: 'Paciente de Prueba (Guía Médica)',
      subtitle: 'Tu expediente de referencia siempre disponible',
      icon: <BookOpen size={24} className="text-indigo-600" />,
      badge: 'Paso 2 • Referencia',
      description:
        'En tu lista de pacientes encontrarás el expediente "#EXP-GUIA-001 — Paciente de Prueba (Guía Médica)". Contiene ejemplos reales pre-llenados para que el médico consulte en caso de duda.',
      highlights: [
        'Historia Clínica: Ejemplo de alergias, antecedentes patológicos y observaciones.',
        'Odontograma FDI: Piezas marcadas con caries, resinas y tratamientos reales.',
        'Nota de Evolución SOAP: Ejemplo de nota médica sellada criptográficamente.',
        'Receta y Pagos: Formato de prescripción con membrete y estado de cuenta.',
      ],
      tip: 'Puedes revisar el Paciente de Prueba libremente sin afectar a tus pacientes reales.',
      actionLabel: onSelectGuidePatient ? 'Ver Paciente de Prueba ahora' : undefined,
      onAction: onSelectGuidePatient
        ? () => {
            onSelectGuidePatient();
            onClose();
          }
        : undefined,
    },
    {
      title: 'Odontograma FDI y Presupuestos',
      subtitle: 'Diagnóstico visual pieza por pieza y cotización automática',
      icon: <Clipboard size={24} className="text-teal-600" />,
      badge: 'Paso 3 • Odontograma',
      description:
        'En la pestaña "Odontograma y Presupuestos" puedes alternar entre dentición Adulto, Pediátrico o Mixto, marcar hallazgos en cada cara del diente y generar presupuestos profesionales.',
      highlights: [
        'Haz clic en cualquier pieza dental para asignar estado o tratamiento del catálogo.',
        'El presupuesto calcula automáticamente subtotales, descuentos y avance.',
        'Imprime en PDF o envía el presupuesto por correo electrónico directamente al paciente.',
      ],
      tip: 'El perfil de Recepción únicamente puede imprimir o enviar presupuestos ya creados, sin poder ver ni modificar el Odontograma.',
    },
    {
      title: 'Notas de Evolución (NOM-004) y Recetas',
      subtitle: 'Cumplimiento clínico con sellado de integridad SHA-256',
      icon: <FileText size={24} className="text-blue-600" />,
      badge: 'Paso 4 • Evolución y Recetas',
      description:
        'Cada nota de evolución sigue el estándar clínico (Motivo, Exploración, Diagnóstico, Nota y Plan). Cuenta con una ventana de 24 horas para correcciones antes de quedar sellada.',
      highlights: [
        'Usa "Firmar y Sellar" para bloquear la nota al instante con sello SHA-256.',
        'Las recetas y notas nunca se borran físicamente; en caso de error se anulan lógicamente con justificación.',
        'Configura tu cédula, especialidad y universidad en "Mi Membrete (Sucursal)".',
      ],
      tip: 'Puedes adjuntar radiografías o consentimientos firmados (PNG, JPG, WEBP o PDF) directamente dentro de cada nota.',
    },
    {
      title: 'Agenda Multi-Médico y Cobranza',
      subtitle: 'Control de consultorios, abonos y respaldos automáticos',
      icon: <Calendar size={24} className="text-purple-600" />,
      badge: 'Paso 5 • Operación',
      description:
        'Agenda citas validando disponibilidad por médico y sucursal, sincroniza con Google Calendar mediante enlace privado .ics y lleva el control de abonos y saldos.',
      highlights: [
        'En "Pagos y Abonos" registra pagos parciales y genera el Estado de Cuenta.',
        'La base de datos realiza respaldos automáticos verificados cada 24 horas.',
        'Como Administrador puedes revisar la bitácora NOM-024 en "Auditoría y Respaldos".',
      ],
      tip: 'Recuerda cambiar la contraseña inicial (Ab123456) de tus cuentas desde Administración > Usuarios.',
      actionLabel: onNavigateSection ? 'Ir a la Agenda' : undefined,
      onAction: onNavigateSection
        ? () => {
            onNavigateSection('consultas');
            onClose();
          }
        : undefined,
    },
  ];

  const assistantSteps: TourStep[] = [
    {
      title: '¡Bienvenida a Recepción KoneneKoh!',
      subtitle: 'Guía rápida para gestión de agenda, pacientes y cobranza',
      icon: <UserCheck size={24} className="text-purple-600" />,
      badge: 'Paso 1 • Bienvenida',
      description:
        'Tu estación está optimizada para atender al paciente en recepción de manera ágil y segura, protegiendo la confidencialidad clínica conforme a la normativa sanitaria.',
      highlights: [
        'Puedes consultar la agenda de todos los médicos activos y filtrar por sucursal.',
        'Puedes dar de alta pacientes nuevos y actualizar sus datos de contacto.',
        'Puedes imprimir o enviar presupuestos, recetas y estados de cuenta.',
      ],
      tip: 'Esta guía siempre estará disponible en el botón "Guía" de la barra superior cuando necesites consultarla.',
    },
    {
      title: 'Agenda y Disponibilidad de Consultorios',
      subtitle: 'Control de citas por médico y sede',
      icon: <Calendar size={24} className="text-cyan-600" />,
      badge: 'Paso 2 • Agenda',
      description:
        'Desde "Agenda y Consultas" visualizas los horarios ocupados de cada especialista para evitar empalmes en el mismo consultorio.',
      highlights: [
        'Filtra la agenda por Médico o por Sucursal.',
        'Al agendar una cita, el sistema valida disponibilidad automática del doctor.',
        'Confirma asistencia o reprograma citas en un clic.',
      ],
      tip: 'Si un paciente pregunta por su cita, usa el buscador superior para localizar su expediente al instante.',
      actionLabel: onNavigateSection ? 'Abrir Agenda' : undefined,
      onAction: onNavigateSection
        ? () => {
            onNavigateSection('consultas');
            onClose();
          }
        : undefined,
    },
    {
      title: 'Cobranza, Presupuestos y Recetas',
      subtitle: 'Registro de abonos y entrega de documentos',
      icon: <Wallet size={24} className="text-emerald-600" />,
      badge: 'Paso 3 • Cobranza',
      description:
        'Selecciona un paciente para registrar sus abonos en "Pagos y Abonos", entregar su Estado de Cuenta impreso o por correo, e imprimir recetas o presupuestos autorizados.',
      highlights: [
        'En "Presupuestos": imprime en PDF o envía por correo el plan de tratamiento.',
        'En "Pagos y Abonos": registra efectivo, tarjeta o transferencia SPEI.',
        'En "Recetas": imprime la receta emitida por el médico tratante.',
      ],
      tip: 'Por privacidad médica, la historia clínica y el odontograma permanecen visibles únicamente para los doctores.',
    },
  ];

  const steps = isAssistant ? assistantSteps : doctorAdminSteps;
  const current = steps[stepIdx] || steps[0];
  const isLast = stepIdx === steps.length - 1;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-cyan-100 overflow-hidden animate-in fade-in zoom-in-95">
        {/* Progress Header */}
        <div className="bg-gradient-to-r from-[#0f4c5c] via-[#0077b6] to-[#0096c7] px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <span className="text-[11px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full">
              {current.badge}
            </span>
            <span className="text-xs text-cyan-100 font-semibold">
              {stepIdx + 1} de {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-xl hover:bg-white/20 text-white/90 transition-colors"
            title="Cerrar guía"
          >
            <X size={18} />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full bg-slate-100">
          <div
            className="h-full bg-gradient-to-r from-[#00b4d8] to-[#2ec4b6] transition-all duration-300"
            style={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="flex items-start space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-50 border border-cyan-100 flex items-center justify-center shrink-0">
              {current.icon}
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 leading-snug">{current.title}</h3>
              <p className="text-xs font-bold text-cyan-700">{current.subtitle}</p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {current.description}
          </p>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2">
            {current.highlights.map((h, i) => (
              <div key={i} className="flex items-start space-x-2 text-xs text-slate-700">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>{h}</span>
              </div>
            ))}
          </div>

          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 flex items-start space-x-2.5 text-xs text-amber-900">
            <ShieldCheck size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-black">Tip práctico: </span>
              <span>{current.tip}</span>
            </div>
          </div>

          {current.actionLabel && current.onAction && (
            <div>
              <button
                type="button"
                onClick={current.onAction}
                className="px-4 py-2 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 font-black text-xs rounded-xl transition-colors inline-flex items-center space-x-1.5"
              >
                <Stethoscope size={14} />
                <span>{current.actionLabel}</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            Saltar guía
          </button>

          <div className="flex items-center space-x-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl flex items-center space-x-1"
              >
                <ChevronLeft size={14} />
                <span>Anterior</span>
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-gradient-to-r from-[#0077b6] to-[#00b4d8] hover:from-[#023e8a] hover:to-[#0077b6] text-white font-black text-xs rounded-xl shadow-sm flex items-center space-x-1.5"
              >
                <CheckCircle2 size={14} />
                <span>Finalizar Guía</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.min(steps.length - 1, s + 1))}
                className="px-5 py-2 bg-[#0077b6] hover:bg-[#023e8a] text-white font-black text-xs rounded-xl shadow-sm flex items-center space-x-1"
              >
                <span>Siguiente</span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
