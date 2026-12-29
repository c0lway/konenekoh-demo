import React, { useState, useEffect } from 'react';
import { Doctor, Location, ClinicaConfig } from '../../types';
import { api } from '../../services/api';
import { toast } from '../UI/FeedbackProvider';
import { 
  X, Stethoscope, Building2, Check, Upload, Palette, 
  FileBadge, MapPin, Phone, Mail, Eye, Sparkles, ShieldCheck 
} from 'lucide-react';

interface DoctorMembreteModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctor: Doctor | null;
  locations: Location[];
  clinicaConfig: ClinicaConfig;
  onSaved: (updated: Doctor) => void;
}

export const DoctorMembreteModal: React.FC<DoctorMembreteModalProps> = ({
  isOpen,
  onClose,
  doctor,
  locations,
  clinicaConfig,
  onSaved,
}) => {
  const [formData, setFormData] = useState<Partial<Doctor>>({});
  const [saving, setSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  useEffect(() => {
    if (doctor && isOpen) {
      const assignedLoc = locations.find(l => l.id === doctor.location_id);
      setFormData({
        nombre: doctor.nombre,
        especialidad: doctor.especialidad,
        cedula: doctor.cedula || '',
        registro_ssa: doctor.registro_ssa || '',
        telefono: doctor.telefono || assignedLoc?.telefono || '',
        whatsapp: doctor.whatsapp || '',
        email: doctor.email || '',
        membrete_titulo: doctor.membrete_titulo || clinicaConfig.nombre_comercial || 'KoneneKoh Smile Maker',
        membrete_eslogan: doctor.membrete_eslogan || doctor.especialidad || clinicaConfig.eslogan || '',
        membrete_color: doctor.membrete_color || assignedLoc?.color || clinicaConfig.color_primario || '#06b6d4',
        membrete_logo: doctor.membrete_logo || clinicaConfig.logotipo_url || '',
        membrete_direccion: doctor.membrete_direccion || assignedLoc?.direccion || clinicaConfig.direccion || '',
        membrete_nota_pie: doctor.membrete_nota_pie || clinicaConfig.nota_pie_receta || '',
      });
      setSavedSuccess(false);
    }
  }, [doctor, isOpen, locations, clinicaConfig]);

  if (!isOpen || !doctor) return null;

  const assignedLocation = locations.find(l => l.id === doctor.location_id);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('La imagen supera los 2MB. Elige una imagen más ligera.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result) {
        setFormData(prev => ({ ...prev, membrete_logo: ev.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLoadBranchDefaults = () => {
    if (!assignedLocation) return;
    setFormData(prev => ({
      ...prev,
      membrete_titulo: `${clinicaConfig.nombre_comercial} · ${assignedLocation.nombre.replace('KoneneKoh ', '')}`,
      membrete_direccion: assignedLocation.direccion || clinicaConfig.direccion || '',
      telefono: assignedLocation.telefono || prev.telefono || '',
      membrete_color: assignedLocation.color || clinicaConfig.color_primario || '#06b6d4',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const updated = await api.updateDoctorMembrete(doctor.id, formData);
      setSavedSuccess(true);
      onSaved(updated);
      setTimeout(() => {
        setSavedSuccess(false);
      }, 2500);
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar el membrete médico');
    } finally {
      setSaving(false);
    }
  };

  const accentColor = formData.membrete_color || '#06b6d4';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-100">
        
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#0f4c5c] via-cyan-700 to-teal-600 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/20 rounded-2xl backdrop-blur-md">
              <Stethoscope size={24} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">
                Mi Perfil Médico & Membrete por Sucursal
              </h2>
              <p className="text-xs text-cyan-100 font-medium">
                Personaliza tus datos sanitarios, cédula y logotipo oficial que aparecerán en tus recetas y presupuestos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Assigned Branch Card */}
          <div className="bg-cyan-50/80 border border-cyan-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div 
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black shadow-xs shrink-0"
                style={{ backgroundColor: assignedLocation?.color || '#06b6d4' }}
              >
                <Building2 size={20} />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-700 block">
                  Sucursal Asignada para Atención Clínica
                </span>
                <h4 className="text-sm font-black text-slate-900">
                  {assignedLocation?.nombre || doctor.location_nombre || 'Sucursal Principal'}
                  {assignedLocation?.codigo ? ` (${assignedLocation.codigo})` : ''}
                </h4>
                <p className="text-xs text-slate-600">
                  📍 {assignedLocation?.direccion || 'Dirección institucional'} • 📞 {assignedLocation?.telefono || clinicaConfig.telefono}
                </p>
              </div>
            </div>

            {assignedLocation && (
              <button
                type="button"
                onClick={handleLoadBranchDefaults}
                className="px-3.5 py-2 bg-white hover:bg-cyan-100 text-cyan-800 border border-cyan-300 text-xs font-bold rounded-xl shadow-2xs flex items-center space-x-1.5 transition-all"
              >
                <Sparkles size={14} className="text-cyan-600" />
                <span>Cargar Datos de Sucursal</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* LEFT: FORM FIELDS */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nombre en Receta / Firma *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.nombre || ''}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className="w-full text-xs font-semibold px-3.5 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Especialidad Odontológica *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.especialidad || ''}
                    onChange={(e) => setFormData({ ...formData, especialidad: e.target.value })}
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cédula Profesional & Especialidad *
                  </label>
                  <input
                    type="text"
                    value={formData.cedula || ''}
                    onChange={(e) => setFormData({ ...formData, cedula: e.target.value })}
                    placeholder="Ej. Céd. Prof. 8745192 · Esp. 491028"
                    className="w-full text-xs font-mono px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Registro Sanitario / SSA / COFEPRIS
                  </label>
                  <input
                    type="text"
                    value={formData.registro_ssa || ''}
                    onChange={(e) => setFormData({ ...formData, registro_ssa: e.target.value })}
                    placeholder="Ej. Aut. COFEPRIS 2026-QRO-01"
                    className="w-full text-xs font-mono px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Encabezado del Membrete (Título)
                  </label>
                  <input
                    type="text"
                    value={formData.membrete_titulo || ''}
                    onChange={(e) => setFormData({ ...formData, membrete_titulo: e.target.value })}
                    placeholder="Ej. KoneneKoh Juriquilla · Ortodoncia"
                    className="w-full text-xs font-bold px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Subtítulo / Eslogan en Membrete
                  </label>
                  <input
                    type="text"
                    value={formData.membrete_eslogan || ''}
                    onChange={(e) => setFormData({ ...formData, membrete_eslogan: e.target.value })}
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Dirección Impresa en Membrete (Sucursal Asignada)
                </label>
                <input
                  type="text"
                  value={formData.membrete_direccion || ''}
                  onChange={(e) => setFormData({ ...formData, membrete_direccion: e.target.value })}
                  className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={formData.telefono || ''}
                    onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={formData.whatsapp || ''}
                    onChange={(e) => setFormData({ ...formData, whatsapp: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Color Acento</label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setFormData({ ...formData, membrete_color: e.target.value })}
                      className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
                    />
                    <span className="text-[11px] font-mono text-slate-500">{accentColor}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    URL de Logotipo Personal / Sucursal
                  </label>
                  <input
                    type="text"
                    value={formData.membrete_logo || ''}
                    onChange={(e) => setFormData({ ...formData, membrete_logo: e.target.value })}
                    placeholder="https://..."
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="w-full px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center space-x-1.5 border border-slate-300">
                    <Upload size={14} />
                    <span>Subir Imagen de Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nota al Pie Personalizada (Recetas y Presupuestos)
                </label>
                <textarea
                  rows={2}
                  value={formData.membrete_nota_pie || ''}
                  onChange={(e) => setFormData({ ...formData, membrete_nota_pie: e.target.value })}
                  placeholder="Indicaciones de contacto o advertencias médicas al pie del documento..."
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            {/* RIGHT: LIVE LETTERHEAD PREVIEW */}
            <div className="lg:col-span-5 bg-slate-100 p-4 rounded-2xl border border-slate-200 space-y-3 sticky top-0">
              <div className="flex items-center justify-between text-xs font-black text-slate-600 uppercase tracking-wider">
                <span className="flex items-center space-x-1.5">
                  <Eye size={14} className="text-cyan-700" />
                  <span>Vista Previa en Tiempo Real</span>
                </span>
                <span className="text-[10px] px-2 py-0.5 bg-white rounded-full border border-slate-200">
                  Receta / Presupuesto
                </span>
              </div>

              <div className="bg-white rounded-xl shadow-md border border-slate-200 p-5 space-y-4">
                {/* Preview Header */}
                <div className="flex items-start justify-between border-b-2 pb-3 gap-2" style={{ borderColor: accentColor }}>
                  <div className="flex items-start space-x-2.5 min-w-0">
                    {formData.membrete_logo ? (
                      <img
                        src={formData.membrete_logo}
                        alt="Logo"
                        className="h-12 w-12 object-contain rounded-lg border border-slate-200 p-0.5 shrink-0"
                      />
                    ) : (
                      <div
                        className="h-12 w-12 rounded-lg flex items-center justify-center font-black text-white text-sm shrink-0"
                        style={{ backgroundColor: accentColor }}
                      >
                        KK
                      </div>
                    )}
                    <div className="min-w-0">
                      <h5 className="text-xs font-black truncate" style={{ color: accentColor }}>
                        {formData.membrete_titulo || clinicaConfig.nombre_comercial}
                      </h5>
                      <p className="text-[10px] font-bold text-slate-600 truncate">
                        {formData.membrete_eslogan || formData.especialidad}
                      </p>
                      <p className="text-[10px] font-black text-slate-800 mt-1 truncate">
                        {formData.nombre}
                      </p>
                      <p className="text-[9px] font-mono text-slate-500 truncate">
                        {formData.cedula || 'Céd. Prof.'}
                        {formData.registro_ssa ? ` · ${formData.registro_ssa}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right text-[9px] text-slate-500 shrink-0 max-w-[130px]">
                    <p className="font-semibold text-slate-700 leading-tight">
                      {formData.membrete_direccion || assignedLocation?.direccion || clinicaConfig.direccion}
                    </p>
                    <p className="mt-0.5">Tel: {formData.telefono || clinicaConfig.telefono}</p>
                    {formData.email && <p className="truncate">{formData.email}</p>}
                  </div>
                </div>

                {/* Body Mock */}
                <div className="py-3 space-y-2 opacity-50">
                  <div className="h-3 bg-slate-200 rounded w-1/3" />
                  <div className="h-2.5 bg-slate-100 rounded w-full" />
                  <div className="h-10 border border-dashed border-slate-300 rounded-lg flex items-center justify-center text-[10px] text-slate-400">
                    Prescripción Rx / Desglose de Presupuesto
                  </div>
                </div>

                {/* Signature & Footer */}
                <div className="pt-4 border-t border-slate-100 text-center space-y-2">
                  <div className="w-40 mx-auto border-t border-slate-400 pt-1">
                    <p className="text-[10px] font-black text-slate-800">{formData.nombre}</p>
                    <p className="text-[8px] text-slate-400 uppercase">Firma Autorizada</p>
                  </div>
                  <p className="text-[8px] italic text-slate-400 leading-tight">
                    {formData.membrete_nota_pie || 'Documento clínico emitido bajo estándares NOM-004-SSA3.'}
                  </p>
                </div>
              </div>
            </div>

          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <div>
              {savedSuccess && (
                <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                  <Check size={14} className="mr-1.5" /> Membrete del médico guardado correctamente
                </span>
              )}
            </div>
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 text-xs font-black bg-[#0077b6] hover:bg-[#023e8a] text-white rounded-xl shadow-md flex items-center space-x-2 active:scale-95 transition-all"
              >
                <Check size={16} />
                <span>{saving ? 'Guardando...' : 'Guardar Mi Membrete'}</span>
              </button>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
};
