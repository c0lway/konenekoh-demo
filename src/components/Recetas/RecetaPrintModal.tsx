import React, { useState } from 'react';
import { RecetaMedica, Patient, ClinicaConfig } from '../../types';
import { X, Printer, ShieldCheck, Pill, AlertTriangle, FileText } from 'lucide-react';
import { KonenekohIsotipo, hasCustomClinicLogo } from '../UI/KonenekohIsotipo';

interface RecetaPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  receta: RecetaMedica;
  patient: Patient;
  clinicaConfig: ClinicaConfig;
}

export const RecetaPrintModal: React.FC<RecetaPrintModalProps> = ({
  isOpen,
  onClose,
  receta,
  patient,
  clinicaConfig,
}) => {
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  if (!isOpen) return null;

  const isLandscape = orientation === 'landscape';

  const calculateAge = (dateStr?: string) => {
    if (!dateStr) return '';
    const birth = new Date(dateStr);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return `${age} años`;
  };

  const handleTriggerPrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in print:p-0 print:bg-white print:static print:z-0">
      <style>{`
        @media print {
          @page {
            size: letter ${orientation};
            margin: ${isLandscape ? '8mm' : '12mm'};
          }
        }
      `}</style>

      {/* Modal Container */}
      <div
        className={`bg-white w-full ${
          isLandscape ? 'max-w-5xl' : 'max-w-3xl'
        } max-h-[94vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 print:max-w-none print:max-h-none print:shadow-none print:border-none print:rounded-none transition-all`}
      >
        {/* Print Bar (Hidden during print) */}
        <div className="px-6 py-4 bg-slate-800 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <Pill size={18} />
            </span>
            <div>
              <h3 className="text-sm font-bold">Receta Médica / Odontológica Oficial</h3>
              <p className="text-xs text-slate-400">Elige formato Vertical u Horizontal antes de imprimir</p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {/* Orientation Toggle */}
            <div className="flex items-center bg-slate-900/80 p-1 rounded-xl border border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center space-x-1 ${
                  !isLandscape ? 'bg-cyan-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileText size={13} />
                <span>Vertical</span>
              </button>
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center space-x-1 ${
                  isLandscape ? 'bg-cyan-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileText size={13} className="rotate-90" />
                <span>Horizontal</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleTriggerPrint}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow flex items-center space-x-1.5 transition-all"
            >
              <Printer size={15} />
              <span>Imprimir / Guardar PDF</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Printable Letterhead Document */}
        <div
          className={`flex-1 overflow-y-auto ${
            isLandscape ? 'p-6 print:p-3 space-y-3' : 'p-8 print:p-6 space-y-5'
          } print:overflow-visible text-slate-800 printable-receta`}
        >
          {/* 1. CLINIC LETTERHEAD */}
          <div
            className={`flex items-start justify-between border-b-2 ${isLandscape ? 'pb-2.5' : 'pb-4'}`}
            style={{ borderColor: clinicaConfig.color_primario || '#06b6d4' }}
          >
            <div className="flex items-start space-x-3.5">
              {hasCustomClinicLogo(clinicaConfig.logotipo_url) ? (
                <img
                  src={clinicaConfig.logotipo_url}
                  alt={clinicaConfig.nombre_comercial}
                  className={`${isLandscape ? 'h-12 w-12' : 'h-16 w-16'} object-contain rounded-xl p-1 border border-slate-200`}
                />
              ) : (
                <KonenekohIsotipo
                  variant="badge"
                  primaryColor={clinicaConfig.color_primario}
                  className={isLandscape ? 'h-12 w-12' : 'h-16 w-16'}
                  title={clinicaConfig.nombre_comercial}
                />
              )}
              <div className="space-y-0.5">
                <h1
                  className={`${isLandscape ? 'text-base' : 'text-lg'} font-black tracking-tight`}
                  style={{ color: clinicaConfig.color_primario || '#06b6d4' }}
                >
                  {clinicaConfig.nombre_comercial}
                </h1>
                <p className="text-xs font-bold text-slate-600">
                  {clinicaConfig.eslogan || 'Odontopediatría & Ortodoncia Especializada'}
                </p>
                <div className="text-[11px] text-slate-600">
                  <span className="font-bold text-slate-800">
                    {receta.doctor || clinicaConfig.responsable_sanitario}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 ml-2">
                    {receta.cedula || clinicaConfig.cedula_profesional}
                    {clinicaConfig.registro_ssa ? ` • ${clinicaConfig.registro_ssa}` : ''}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right text-[10px] text-slate-500 space-y-0.5 max-w-xs">
              <p className="font-medium text-slate-700 leading-tight">
                {receta.sucursal_direccion || clinicaConfig.direccion}
              </p>
              <p>
                <strong>Tel:</strong> {receta.sucursal_telefono || clinicaConfig.telefono}
                {clinicaConfig.whatsapp ? ` • WhatsApp: ${clinicaConfig.whatsapp}` : ''}
              </p>
              <p className="font-mono font-bold text-slate-700">
                Folio: {receta.folio} • {receta.fecha}
              </p>
            </div>
          </div>

          {receta.estatus === 'ANULADA' && (
            <div className="p-2.5 bg-rose-50 border-2 border-rose-300 rounded-xl text-xs text-rose-900 font-bold text-center">
              DOCUMENTO ANULADO POR {receta.anulada_por || 'EL MÉDICO'} ({receta.anulada_en?.split('T')[0] || ''}) — MOTIVO: {receta.motivo_anulacion || 'Anulación clínica'}
            </div>
          )}

          {/* 2. PATIENT VITALS & DATA */}
          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div>
              <span className="block text-[9px] font-black uppercase text-slate-400">Paciente</span>
              <span className="font-black text-slate-800">{patient.nombre}</span>
            </div>
            <div>
              <span className="block text-[9px] font-black uppercase text-slate-400">Expediente / Edad</span>
              <span className="font-semibold text-slate-700">
                {patient.expediente} • {calculateAge(patient.fecha_nacimiento) || 'Edad n/d'}
              </span>
            </div>
            <div>
              <span className="block text-[9px] font-black uppercase text-slate-400">Somatometría</span>
              <span className="text-slate-700 font-medium">
                {receta.peso ? `Peso: ${receta.peso}` : ''} {receta.talla ? `• Talla: ${receta.talla}` : ''} {receta.temperatura ? `• Temp: ${receta.temperatura}` : ''}
                {!receta.peso && !receta.talla && !receta.temperatura ? 'No registrada' : ''}
              </span>
            </div>
            <div>
              <span className="block text-[9px] font-black uppercase text-slate-400">Alergias</span>
              <span className={`font-bold ${receta.alergias && receta.alergias.toLowerCase() !== 'negadas' ? 'text-rose-600' : 'text-slate-700'}`}>
                {receta.alergias || 'Negadas'}
              </span>
            </div>
          </div>

          {receta.diagnostico && (
            <div className="text-xs px-3 py-1.5 bg-cyan-50/60 border border-cyan-100 rounded-xl">
              <span className="font-bold text-cyan-900 mr-1.5">Diagnóstico:</span>
              <span className="text-cyan-800">{receta.diagnostico}</span>
            </div>
          )}

          {/* 3. ADAPTIVE BODY (1-col Portrait vs 2-col Landscape) */}
          <div className={isLandscape ? 'grid grid-cols-12 gap-5 items-start pt-1' : 'space-y-5'}>
            {/* Rx Medications */}
            <div className={isLandscape ? 'col-span-7 space-y-3' : 'space-y-4 pt-1'}>
              <div className="flex items-center space-x-2 text-slate-800">
                <span className="text-2xl font-serif font-black italic text-cyan-700">Rx.</span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Prescripción Farmacológica</span>
              </div>

              <div className="space-y-2.5 pl-2">
                {receta.medicamentos && receta.medicamentos.length > 0 ? (
                  receta.medicamentos.map((med, idx) => (
                    <div key={idx} className="border-l-2 border-cyan-500 pl-3 py-0.5 space-y-0.5">
                      <div className="flex items-baseline space-x-2">
                        <span className="font-mono text-xs font-black text-cyan-700">{idx + 1}.</span>
                        <h4 className="text-sm font-bold text-slate-900">{med.nombre}</h4>
                      </div>
                      <div className="text-xs text-slate-700 pl-4 space-y-0.5">
                        <p>
                          <strong className="text-slate-800">Dosis / Frecuencia:</strong> {med.dosis}
                          {med.duracion ? ` • durante ${med.duracion}` : ''}
                        </p>
                        {med.indicacion && (
                          <p className="text-slate-500 italic text-[11px]">
                            Indicación: {med.indicacion}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 italic">No se agregaron medicamentos a la receta.</p>
                )}
              </div>
            </div>

            {/* Right / Bottom: General Instructions & Signature */}
            <div className={isLandscape ? 'col-span-5 space-y-4 flex flex-col justify-between' : 'space-y-5'}>
              {receta.indicaciones_generales && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
                  <span className="block text-[10px] font-black uppercase text-slate-500">
                    Indicaciones Generales y Cuidados:
                  </span>
                  <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                    {receta.indicaciones_generales}
                  </p>
                </div>
              )}

              <div className={isLandscape ? 'pt-6 space-y-3' : 'pt-8 space-y-6'}>
                <div className="text-center">
                  <div className="border-t border-slate-400 w-56 mx-auto pt-2">
                    <p className="font-bold text-xs text-slate-800">
                      {receta.doctor || clinicaConfig.responsable_sanitario}
                    </p>
                    <p className="font-mono text-[10px] text-slate-500">
                      {receta.cedula || clinicaConfig.cedula_profesional}
                    </p>
                    <p className="text-[9px] text-slate-400 uppercase tracking-wider mt-0.5">
                      Firma y Sello del Odontólogo
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* LEGAL FOOTER */}
          <p className="text-[9px] text-slate-400 text-center italic max-w-2xl mx-auto leading-tight pt-2 border-t border-slate-100">
            {clinicaConfig.nota_pie_receta ||
              'En caso de reacción alérgica o efecto adverso, suspenda el medicamento y comuníquese inmediatamente al consultorio.'}
          </p>
        </div>
      </div>
    </div>
  );
};
