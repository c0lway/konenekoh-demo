import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Patient,
  Doctor,
  UserAccount,
  CatalogoCie10,
  PacienteDiagnostico,
  TipoDiagnostico,
} from '../../types';
import { api } from '../../services/api';
import { toast, confirmAction } from '../UI/FeedbackProvider';
import {
  FDI_TEETH_OPTIONS,
  calcularEdadPaciente,
  normalizarSexoCie10,
  normalizeCie10Search,
  validarCompatibilidadCie10Frontend,
} from '../../utils/cie10';
import {
  Stethoscope,
  Search,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  AlertTriangle,
  ShieldCheck,
  Lock,
  Calendar,
  FileText,
  ChevronDown,
  Tag,
} from 'lucide-react';

interface DiagnosticosModuleProps {
  patient: Patient;
  doctors: Doctor[];
  loggedDoctor: Doctor | null;
  currentUser: UserAccount;
  isAssistant?: boolean;
}

export const DiagnosticosModule: React.FC<DiagnosticosModuleProps> = ({
  patient,
  doctors,
  loggedDoctor,
  currentUser,
  isAssistant = false,
}) => {
  const [diagnosticos, setDiagnosticos] = useState<PacienteDiagnostico[]>([]);
  const [catalogo, setCatalogo] = useState<CatalogoCie10[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Combobox CIE-10 state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [selectedCie10, setSelectedCie10] = useState<CatalogoCie10 | null>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);

  // Form fields
  const [editingId, setEditingId] = useState<number | null>(null);
  const [organoFdi, setOrganoFdi] = useState<string>('');
  const [tipoDiagnostico, setTipoDiagnostico] = useState<TipoDiagnostico>('Presuntivo');
  const [fechaRegistro, setFechaRegistro] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [notasClinicas, setNotasClinicas] = useState<string>('');
  const [filterTipo, setFilterTipo] = useState<'TODOS' | 'Presuntivo' | 'Definitivo'>('TODOS');

  useEffect(() => {
    if (!isAssistant) {
      loadData();
    }
  }, [patient.id, isAssistant]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [hist, cat] = await Promise.all([
        api.getPatientDiagnosticos(patient.id),
        api.searchCie10('', 200),
      ]);
      setDiagnosticos(hist);
      setCatalogo(cat);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo cargar el historial de diagnósticos CIE-10');
    } finally {
      setLoading(false);
    }
  };

  const patientAge = useMemo(() => calcularEdadPaciente(patient.fecha_nacimiento), [patient.fecha_nacimiento]);
  const patientSexCode = useMemo(() => normalizarSexoCie10(patient.genero), [patient.genero]);

  const filteredCatalog = useMemo(() => {
    const q = normalizeCie10Search(searchQuery);
    if (!q) return catalogo;
    const qNoDot = q.replace(/\./g, '');
    return catalogo.filter((item) => {
      const c = normalizeCie10Search(item.codigo);
      const cNoDot = c.replace(/\./g, '');
      return (
        c.includes(q) ||
        cNoDot.includes(qNoDot) ||
        normalizeCie10Search(item.descripcion).includes(q) ||
        normalizeCie10Search(item.categoria).includes(q)
      );
    });
  }, [catalogo, searchQuery]);

  const selectedCompat = useMemo(() => {
    if (!selectedCie10) return null;
    return validarCompatibilidadCie10Frontend(selectedCie10, patient);
  }, [selectedCie10, patient]);

  const fdiPermanent = useMemo(() => FDI_TEETH_OPTIONS.filter((t) => t.dentition === 'Adulto'), []);
  const fdiDeciduous = useMemo(() => FDI_TEETH_OPTIONS.filter((t) => t.dentition === 'Pediátrico'), []);

  const filteredHistory = useMemo(() => {
    if (filterTipo === 'TODOS') return diagnosticos;
    return diagnosticos.filter((d) => d.tipo_diagnostico === filterTipo);
  }, [diagnosticos, filterTipo]);

  const resetForm = () => {
    setEditingId(null);
    setSelectedCie10(null);
    setSearchQuery('');
    setOrganoFdi('');
    setTipoDiagnostico('Presuntivo');
    setFechaRegistro(new Date().toISOString().split('T')[0]);
    setNotasClinicas('');
    setDropdownOpen(false);
  };

  const handleSelectCie10 = (item: CatalogoCie10) => {
    setSelectedCie10(item);
    setSearchQuery(`${item.codigo} · ${item.descripcion}`);
    setDropdownOpen(false);
  };

  const handleStartEdit = (diag: PacienteDiagnostico) => {
    const matched =
      catalogo.find((c) => c.id === diag.catalogo_cie10_id || c.codigo === diag.codigo) || {
        id: diag.catalogo_cie10_id,
        codigo: diag.codigo,
        descripcion: diag.descripcion,
        categoria: diag.categoria,
        sexo_aplicable: diag.sexo_aplicable,
        edad_minima: diag.edad_minima,
        edad_maxima: diag.edad_maxima,
        edad_minima_meses: diag.edad_minima_meses,
        activo: 1,
      };
    setEditingId(diag.id);
    setSelectedCie10(matched);
    setSearchQuery(`${matched.codigo} · ${matched.descripcion}`);
    setOrganoFdi(diag.organo_dentario_fdi || '');
    setTipoDiagnostico(diag.tipo_diagnostico === 'Definitivo' ? 'Definitivo' : 'Presuntivo');
    setFechaRegistro(diag.fecha_registro || new Date().toISOString().split('T')[0]);
    setNotasClinicas(diag.notas_clinicas || '');
    setDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCie10) {
      toast.error('Selecciona un código válido del catálogo oficial CIE-10.');
      return;
    }
    if (selectedCompat && !selectedCompat.valid) {
      toast.error(selectedCompat.errors.join(' '));
      return;
    }
    const cleanNotas = notasClinicas.trim();
    if (cleanNotas.length < 3) {
      toast.error('La descripción clínica / evolución es obligatoria conforme a la NOM-024.');
      return;
    }

    const activeDoctor =
      loggedDoctor ||
      doctors.find((d) => d.id === patient.doctor_id) ||
      doctors[0] ||
      null;

    try {
      setSaving(true);
      if (editingId) {
        const updated = await api.updateDiagnostico(editingId, {
          catalogo_cie10_id: selectedCie10.id,
          codigo: selectedCie10.codigo,
          organo_dentario_fdi: organoFdi || null,
          notas_clinicas: cleanNotas,
          tipo_diagnostico: tipoDiagnostico,
          fecha_registro: fechaRegistro,
        });
        setDiagnosticos((prev) => prev.map((d) => (d.id === editingId ? updated : d)));
        toast.success(`Diagnóstico ${updated.codigo} actualizado correctamente.`);
        resetForm();
      } else {
        const created = await api.createPatientDiagnostico(patient.id, {
          catalogo_cie10_id: selectedCie10.id,
          codigo: selectedCie10.codigo,
          organo_dentario_fdi: organoFdi || null,
          notas_clinicas: cleanNotas,
          tipo_diagnostico: tipoDiagnostico,
          fecha_registro: fechaRegistro,
          odontologo_id: currentUser.doctor_id ?? activeDoctor?.id ?? null,
          odontologo_nombre: activeDoctor?.nombre || currentUser.nombre,
        });
        setDiagnosticos((prev) => [created, ...prev]);
        toast.success(`Diagnóstico CIE-10 (${created.codigo}) registrado en el expediente.`);
        resetForm();
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo guardar el diagnóstico.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (diag: PacienteDiagnostico) => {
    const ok = await confirmAction({
      title: `¿Eliminar diagnóstico ${diag.codigo}?`,
      message: `Se eliminará "${diag.codigo} - ${diag.descripcion}"${diag.organo_dentario_fdi ? ` (Pieza ${diag.organo_dentario_fdi})` : ''} del historial del paciente.`,
      confirmLabel: 'Sí, eliminar',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteDiagnostico(diag.id);
      setDiagnosticos((prev) => prev.filter((d) => d.id !== diag.id));
      if (editingId === diag.id) resetForm();
      toast.success(`Diagnóstico ${diag.codigo} eliminado.`);
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar diagnóstico');
    }
  };

  if (isAssistant) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-teal-200 text-center space-y-2">
        <Lock size={32} className="mx-auto text-teal-600 mb-1" />
        <h4 className="text-sm font-bold text-slate-800">Diagnósticos Clínicos Restringidos</h4>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Conforme a la NOM-004-SSA3 y NOM-024-SSA3, el registro y consulta de diagnósticos CIE-10 está reservado al Odontólogo tratante.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Cabecera de módulo + Parámetros NOM-024 del paciente */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-[#F4F9FA] border border-teal-200/80 text-[#0D9488] shrink-0">
              <Stethoscope size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-extrabold text-[#0F3D4C]">
                  Diagnóstico Odontológico (CIE-10)
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-[#0D9488] border border-teal-200">
                  <ShieldCheck size={12} /> NOM-004 · NOM-013 · NOM-024
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Catálogo oficial DGIS SIRES (Bloque K00–K14, Z01.2, S02.5, F45.8) con validación automática por edad y sexo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1.5 rounded-xl bg-[#F4F9FA] border border-slate-200 font-semibold text-[#0F3D4C]">
              Edad validada: {patientAge !== null ? `${patientAge.years} años` : 'Sin fecha de nac.'}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-[#F4F9FA] border border-slate-200 font-semibold text-[#0F3D4C]">
              Sexo: {patientSexCode === 'H' ? 'Masculino (H)' : patientSexCode === 'M' ? 'Femenino (M)' : 'No especificado'}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-[#0F3D4C] text-white font-bold">
              {diagnosticos.length} registrado{diagnosticos.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      {/* Formulario de Registro / Edición */}
      <form
        onSubmit={handleSubmit}
        className={`bg-white rounded-3xl border shadow-xs p-5 sm:p-6 space-y-5 transition-colors ${
          editingId ? 'border-amber-300 ring-2 ring-amber-100' : 'border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${editingId ? 'bg-amber-500' : 'bg-[#0D9488]'}`} />
            <h4 className="text-sm font-extrabold text-[#0F3D4C]">
              {editingId ? 'Editando Diagnóstico CIE-10' : 'Nuevo Registro de Diagnóstico'}
            </h4>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <X size={14} /> Cancelar edición
            </button>
          )}
        </div>

        {/* Buscador Combobox CIE-10 */}
        <div className="space-y-1.5" ref={comboboxRef}>
          <label className="block text-xs font-bold text-[#0F3D4C]">
            Diagnóstico Oficial CIE-10 * <span className="font-normal text-slate-500">(Busca por código ej. K02.1 o término clínico ej. caries, pulpitis, bruxismo)</span>
          </label>
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
                if (selectedCie10 && e.target.value !== `${selectedCie10.codigo} · ${selectedCie10.descripcion}`) {
                  setSelectedCie10(null);
                }
              }}
              placeholder="Escribe código CIE-10 o descripción (114 códigos odontológicos disponibles)..."
              className="w-full pl-10 pr-20 py-3 rounded-2xl border border-slate-300 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488] bg-[#F4F9FA]/50"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {(searchQuery || selectedCie10) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCie10(null);
                    setDropdownOpen(true);
                  }}
                  title="Limpiar búsqueda"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                title="Desplegar catálogo"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#0F3D4C] hover:bg-slate-100"
              >
                <ChevronDown size={16} />
              </button>
            </div>

            {dropdownOpen && (
              <div className="absolute z-40 mt-2 w-full bg-white rounded-2xl border border-slate-200 shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
                {filteredCatalog.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No se encontraron códigos CIE-10 que coincidan con "{searchQuery}".
                  </div>
                ) : (
                  filteredCatalog.map((item) => {
                    const compat = validarCompatibilidadCie10Frontend(item, patient);
                    const isSelected = selectedCie10?.id === item.id || selectedCie10?.codigo === item.codigo;
                    const hasAgeBounds = (item.edad_minima_meses || 0) > 0 || item.edad_minima > 0 || item.edad_maxima < 120;

                    return (
                      <button
                        key={item.codigo}
                        type="button"
                        onClick={() => handleSelectCie10(item)}
                        className={`w-full text-left px-4 py-2.5 transition-colors flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-teal-50'
                            : !compat.valid
                              ? 'bg-rose-50/40 hover:bg-rose-50'
                              : 'hover:bg-[#F4F9FA]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md text-xs font-black bg-[#0F3D4C] text-white tracking-wide">
                              {item.codigo}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-slate-800">
                              {item.descripcion}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {item.categoria}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {!compat.valid && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                              No compatible
                            </span>
                          )}
                          {hasAgeBounds && (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                              {(item.edad_minima_meses || 0) > 0 && item.edad_minima === 0
                                ? `≥${item.edad_minima_meses}m`
                                : `${item.edad_minima}–${item.edad_maxima}a`}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Tarjeta de código CIE-10 seleccionado + Alerta NOM-024 */}
          {selectedCie10 && (
            <div className="mt-2 p-3.5 rounded-2xl bg-[#F4F9FA] border border-teal-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-[#0F3D4C] text-white">
                    {selectedCie10.codigo}
                  </span>
                  <span className="text-sm font-bold text-[#0F3D4C]">{selectedCie10.descripcion}</span>
                </div>
                <span className="text-[11px] font-semibold text-teal-800 bg-teal-100/80 px-2.5 py-0.5 rounded-full">
                  {selectedCie10.categoria}
                </span>
              </div>

              {selectedCompat && !selectedCompat.valid && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                  <div>{selectedCompat.errors.join(' ')}</div>
                </div>
              )}

              {selectedCompat && selectedCompat.valid && selectedCompat.warnings.length > 0 && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
                  <div>{selectedCompat.warnings.join(' ')}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Fila de metadatos: Pieza FDI, Tipo Diagnóstico y Fecha */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Selector de Órgano Dentario FDI */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#0F3D4C]">
              Órgano Dentario (FDI · Opcional)
            </label>
            <select
              value={organoFdi}
              onChange={(e) => setOrganoFdi(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
            >
              <option value="">General / Sin pieza específica</option>
              <optgroup label="Dentición Permanente (Adulto 11–48)">
                {fdiPermanent.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Dentición Temporal (Infantil 51–85)">
                {fdiDeciduous.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Tipo de Diagnóstico */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#0F3D4C]">
              Clasificación Clínica *
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 border border-slate-200">
              {(['Presuntivo', 'Definitivo'] as TipoDiagnostico[]).map((tipo) => {
                const active = tipoDiagnostico === tipo;
                return (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => setTipoDiagnostico(tipo)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                      active
                        ? tipo === 'Definitivo'
                          ? 'bg-[#0D9488] text-white shadow-xs'
                          : 'bg-amber-500 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tipo}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fecha de Registro */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#0F3D4C]">
              Fecha de Registro *
            </label>
            <div className="relative">
              <Calendar size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="date"
                value={fechaRegistro}
                onChange={(e) => setFechaRegistro(e.target.value)}
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
              />
            </div>
          </div>
        </div>

        {/* Descripción clínica / Evolución obligatoria NOM-024 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-[#0F3D4C]">
              Descripción clínica / Evolución * <span className="font-normal text-slate-500">(Obligatoria NOM-024 · El código CIE-10 no sustituye la nota médica)</span>
            </label>
            <span className={`text-[11px] font-semibold ${notasClinicas.trim().length < 3 ? 'text-amber-600' : 'text-teal-700'}`}>
              {notasClinicas.trim().length} caracteres
            </span>
          </div>
          <textarea
            rows={3}
            required
            value={notasClinicas}
            onChange={(e) => setNotasClinicas(e.target.value)}
            placeholder="Describe hallazgos clínicos intraorales, extensión de la lesión, pruebas de vitalidad pulpar, sintomatología o criterio diagnóstico..."
            className="w-full px-4 py-3 rounded-2xl border border-slate-300 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !selectedCie10 || (selectedCompat ? !selectedCompat.valid : false)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold text-white bg-[#0D9488] hover:bg-[#0b7a6f] disabled:opacity-50 disabled:cursor-not-allowed shadow-xs transition-all"
          >
            {editingId ? <Check size={16} /> : <Plus size={16} />}
            <span>
              {saving
                ? 'Guardando...'
                : editingId
                  ? 'Guardar Cambios'
                  : 'Registrar Diagnóstico CIE-10'}
            </span>
          </button>
        </div>
      </form>

      {/* Historial Cronológico de Diagnósticos */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-[#0D9488]" />
            <h4 className="text-sm font-extrabold text-[#0F3D4C]">
              Historial Cronológico de Diagnósticos
            </h4>
          </div>

          <div className="flex items-center gap-1.5">
            {(['TODOS', 'Presuntivo', 'Definitivo'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterTipo(tab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  filterTipo === tab
                    ? 'bg-[#0F3D4C] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab === 'TODOS' ? `Todos (${diagnosticos.length})` : tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400 animate-pulse">
            Cargando diagnósticos del paciente...
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="py-10 text-center space-y-2 bg-[#F4F9FA]/60 rounded-2xl border border-dashed border-slate-200">
            <Stethoscope size={28} className="mx-auto text-slate-300" />
            <p className="text-sm font-bold text-slate-600">Sin diagnósticos CIE-10 registrados</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Utiliza el buscador superior para asignar un código CIE-10 oficial y documentar la valoración clínica del paciente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredHistory.map((diag) => (
              <div
                key={diag.id}
                className="rounded-2xl border border-slate-200 hover:border-teal-300/80 bg-[#F4F9FA]/35 p-4 transition-all space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-[#0F3D4C] text-white">
                        {diag.codigo}
                      </span>
                      <span className="text-sm font-extrabold text-slate-800">
                        {diag.descripcion}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          diag.tipo_diagnostico === 'Definitivo'
                            ? 'bg-teal-50 text-[#0D9488] border-teal-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {diag.tipo_diagnostico}
                      </span>
                      {diag.organo_dentario_fdi ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-cyan-800 border border-cyan-200">
                          <Tag size={11} /> Pieza FDI {diag.organo_dentario_fdi}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                          General
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {diag.categoria}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-bold text-slate-500 bg-white px-2.5 py-1 rounded-xl border border-slate-200">
                      {diag.fecha_registro}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(diag)}
                      title="Editar diagnóstico"
                      className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-[#0D9488] hover:border-teal-300 transition-colors"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(diag)}
                      title="Eliminar diagnóstico"
                      className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-300 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {diag.notas_clinicas}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
                  <span>
                    Odontólogo tratante: <strong className="text-slate-700">{diag.odontologo_nombre || 'Odontólogo tratante'}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
