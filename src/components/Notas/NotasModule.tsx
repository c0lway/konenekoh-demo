import React, { useState, useEffect } from 'react';
import {
  Patient, NotaEvolucion, NotaAdjunto, ClinicaConfig, Doctor, Location, UserAccount
} from '../../types';
import { api, resolveProtectedMediaUrl } from '../../services/api';
import { toast, confirmAction } from '../UI/FeedbackProvider';
import {
  MessageSquare, Plus, Lock, ShieldCheck, Check, Edit2, Ban,
  Clock, Paperclip, FileText, Upload, X, AlertTriangle, Stethoscope
} from 'lucide-react';

interface NotasModuleProps {
  patient: Patient;
  clinicaConfig: ClinicaConfig;
  locations: Location[];
  doctors: Doctor[];
  loggedDoctor: Doctor | null;
  currentUser: UserAccount;
  isAssistant?: boolean;
}

export const NotasModule: React.FC<NotasModuleProps> = ({
  patient,
  clinicaConfig,
  locations,
  doctors,
  loggedDoctor,
  currentUser,
  isAssistant = false,
}) => {
  const [notas, setNotas] = useState<NotaEvolucion[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create / Edit modal state
  const [showForm, setShowForm] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [fecha, setFecha] = useState<string>(new Date().toISOString().split('T')[0]);
  const [motivoAtencion, setMotivoAtencion] = useState<string>('');
  const [exploracionClinica, setExploracionClinica] = useState<string>('');
  const [diagnostico, setDiagnostico] = useState<string>('');
  const [notaTexto, setNotaTexto] = useState<string>('');
  const [planTratamiento, setPlanTratamiento] = useState<string>('');
  const [signosVitales, setSignosVitales] = useState<string>('');
  const [adjuntos, setAdjuntos] = useState<NotaAdjunto[]>([]);
  const [sellarAlGuardar, setSellarAlGuardar] = useState<boolean>(false);
  const [uploadingFile, setUploadingFile] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  // Cancel / Void modal state
  const [voidTarget, setVoidTarget] = useState<NotaEvolucion | null>(null);
  const [voidReason, setVoidReason] = useState<string>('');
  const [voiding, setVoiding] = useState<boolean>(false);

  useEffect(() => {
    if (!isAssistant) {
      loadNotas();
    }
  }, [patient.id, isAssistant]);

  const loadNotas = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await api.getPatientNotas(patient.id);
      setNotas(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudieron cargar las notas de evolución.');
    } finally {
      setLoading(false);
    }
  };

  if (isAssistant) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-purple-200 text-center space-y-2">
        <Lock size={32} className="mx-auto text-purple-600 mb-1" />
        <h4 className="text-sm font-bold text-slate-800">Notas de Evolución Restringidas</h4>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Las notas de evolución médica son confidenciales bajo la NOM-004-SSA3-2012 y de uso exclusivo para el especialista odontológico.
        </p>
      </div>
    );
  }

  const openNewForm = () => {
    setEditingId(null);
    setFecha(new Date().toISOString().split('T')[0]);
    setMotivoAtencion('');
    setExploracionClinica('');
    setDiagnostico('');
    setNotaTexto('');
    setPlanTratamiento('');
    setSignosVitales('');
    setAdjuntos([]);
    setSellarAlGuardar(false);
    setShowForm(true);
  };

  const openEditForm = (n: NotaEvolucion) => {
    setEditingId(n.id);
    setFecha(n.fecha);
    setMotivoAtencion(n.motivo_atencion || '');
    setExploracionClinica(n.exploracion_clinica || '');
    setDiagnostico(n.diagnostico || '');
    setNotaTexto(n.nota || '');
    setPlanTratamiento(n.plan_tratamiento || '');
    setSignosVitales(n.signos_vitales || '');
    setAdjuntos(n.adjuntos || []);
    setSellarAlGuardar(false);
    setShowForm(true);
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.warning('El archivo excede el límite permitido de 50 MB.');
      return;
    }
    try {
      setUploadingFile(true);
      const res = await api.uploadFile(file, 'nota', patient.id);
      setAdjuntos((prev) => [
        ...prev,
        {
          url: res.url,
          original_name: res.original_name,
          mime_type: res.mime_type,
          sha256: res.sha256,
        },
      ]);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo subir el archivo adjunto.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSaveNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notaTexto.trim()) {
      toast.warning('El texto clínico de evolución es obligatorio.');
      return;
    }
    try {
      setSaving(true);
      const patientDoc = doctors.find((d) => d.id === patient.doctor_id);
      const activeDoc = loggedDoctor || patientDoc;

      if (editingId) {
        await api.updateNota(editingId, {
          fecha,
          motivo_atencion: motivoAtencion,
          exploracion_clinica: exploracionClinica,
          diagnostico,
          nota: notaTexto,
          plan_tratamiento: planTratamiento,
          signos_vitales: signosVitales,
          adjuntos,
        });
      } else {
        await api.createPatientNota(patient.id, {
          doctor_id: activeDoc?.id || currentUser.doctor_id || null,
          doctor_nombre: activeDoc?.nombre || currentUser.nombre || clinicaConfig.responsable_sanitario,
          doctor_cedula: activeDoc?.cedula || clinicaConfig.cedula_profesional,
          location_id: activeDoc?.location_id || patient.location_id || locations[0]?.id || 1,
          fecha,
          motivo_atencion: motivoAtencion,
          exploracion_clinica: exploracionClinica,
          diagnostico,
          nota: notaTexto,
          plan_tratamiento: planTratamiento,
          signos_vitales: signosVitales,
          adjuntos,
          sellar_inmediatamente: sellarAlGuardar,
        });
      }

      setShowForm(false);
      await loadNotas();
      toast.success('Nota de evolución guardada correctamente.');
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar la nota clínica.');
    } finally {
      setSaving(false);
    }
  };

  const handleSealNota = async (n: NotaEvolucion) => {
    const ok = await confirmAction({
      title: 'Firmar y sellar nota NOM-004',
      message: '¿Confirmas firmar y sellar definitivamente esta nota clínica? Una vez sellada no podrá modificarse (NOM-004-SSA3-2012).',
      confirmLabel: 'Firmar y sellar',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    try {
      await api.sellarNota(n.id);
      toast.success('Nota clínica sellada definitivamente.');
      await loadNotas();
    } catch (err: any) {
      toast.error(err.message || 'Error al sellar nota clínica.');
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    if (voidReason.trim().length < 5) {
      toast.warning('Ingresa una justificación clínica de al menos 5 caracteres.');
      return;
    }
    try {
      setVoiding(true);
      await api.anularNota(voidTarget.id, voidReason.trim());
      setVoidTarget(null);
      setVoidReason('');
      toast.success('Nota clínica anulada en bitácora.');
      await loadNotas();
    } catch (err: any) {
      toast.error(err.message || 'No se pudo anular la nota.');
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-cyan-50 text-cyan-700 rounded-2xl">
            <MessageSquare size={22} />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-800 flex items-center space-x-2">
              <span>Notas de Evolución Clínica</span>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full">
                NOM-004 / Sellado 24h
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Historial clínico cronológico con firma SHA-256, bloqueo automático tras 24 horas y trazabilidad inmutable
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black rounded-xl shadow-sm flex items-center space-x-1.5 transition-all active:scale-95"
        >
          <Plus size={15} />
          <span>Nueva Nota de Evolución</span>
        </button>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-bold flex items-center space-x-2">
          <AlertTriangle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Timeline */}
      {loading ? (
        <div className="bg-white rounded-3xl p-10 text-center text-slate-400 border border-slate-200 text-xs">
          Cargando historial clínico de evolución...
        </div>
      ) : notas.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 text-center border border-slate-200 space-y-3">
          <MessageSquare size={32} className="mx-auto text-cyan-600 opacity-70" />
          <h4 className="text-sm font-bold text-slate-700">Sin notas de evolución registradas</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Documenta aquí el seguimiento de cada consulta, hallazgos de exploración clínica y plan de tratamiento conforme a la NOM-004-SSA3-2012.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {notas.map((n) => {
            const isVoided = n.estatus === 'ANULADA';
            const isSealed = Boolean(n.bloqueada_edicion || n.sellada === 1);

            return (
              <div
                key={n.id}
                className={`bg-white rounded-3xl p-5 border shadow-xs transition-all space-y-3 ${
                  isVoided
                    ? 'border-rose-200 bg-rose-50/30 opacity-85'
                    : isSealed
                    ? 'border-slate-200'
                    : 'border-cyan-200 ring-1 ring-cyan-100'
                }`}
              >
                {/* Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800">
                        {n.fecha}
                      </span>
                      <span className="text-xs font-bold text-slate-800 flex items-center space-x-1">
                        <Stethoscope size={13} className="text-cyan-600" />
                        <span>{n.doctor_nombre}</span>
                      </span>
                      {n.doctor_cedula && (
                        <span className="text-[11px] font-mono text-slate-500">({n.doctor_cedula})</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      {isVoided ? (
                        <span className="inline-flex items-center space-x-1 font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                          <Ban size={11} />
                          <span>Nota Anulada ({n.anulada_por})</span>
                        </span>
                      ) : isSealed ? (
                        <span className="inline-flex items-center space-x-1 font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          <Lock size={11} />
                          <span>Sellada Inmutable NOM-004</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          <Clock size={11} />
                          <span>Editable ({n.horas_restantes_edicion ?? 24}h restantes)</span>
                        </span>
                      )}

                      {n.hash_integridad && (
                        <span
                          title={`Sello criptográfico SHA-256: ${n.hash_integridad}`}
                          className="font-mono text-[10px] text-slate-400 bg-slate-50 px-2 py-0.5 rounded border border-slate-200"
                        >
                          SHA256: {n.hash_integridad.slice(0, 14)}…
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  {!isVoided && (
                    <div className="flex items-center space-x-1.5">
                      {!isSealed && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(n)}
                            className="px-2.5 py-1.5 text-xs font-bold text-cyan-700 bg-cyan-50 hover:bg-cyan-100 rounded-xl flex items-center space-x-1"
                          >
                            <Edit2 size={13} />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSealNota(n)}
                            className="px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl flex items-center space-x-1"
                          >
                            <ShieldCheck size={13} />
                            <span>Firmar y Sellar</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget(n);
                          setVoidReason('');
                        }}
                        className="px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl flex items-center space-x-1"
                        title="Anulación lógica NOM-004 (conserva historial)"
                      >
                        <Ban size={13} />
                        <span>Anular</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Void justification banner */}
                {isVoided && (
                  <div className="bg-rose-100/70 border border-rose-200 rounded-xl p-2.5 text-xs text-rose-900">
                    <strong>Motivo de anulación ({n.anulada_en?.split('T')[0]}):</strong> {n.motivo_anulacion}
                  </div>
                )}

                {/* Clinical Structured Grid */}
                <div className={`space-y-2.5 text-xs ${isVoided ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                  {(n.motivo_atencion || n.diagnostico || n.signos_vitales) && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      {n.motivo_atencion && (
                        <div>
                          <span className="block text-[10px] font-black uppercase text-slate-400">Motivo de Atención</span>
                          <span className="font-semibold text-slate-800">{n.motivo_atencion}</span>
                        </div>
                      )}
                      {n.diagnostico && (
                        <div>
                          <span className="block text-[10px] font-black uppercase text-slate-400">Diagnóstico</span>
                          <span className="font-bold text-slate-900">{n.diagnostico}</span>
                        </div>
                      )}
                      {n.signos_vitales && (
                        <div>
                          <span className="block text-[10px] font-black uppercase text-slate-400">Signos Vitales</span>
                          <span className="font-mono text-[11px] text-slate-700">{n.signos_vitales}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {n.exploracion_clinica && (
                    <div>
                      <span className="block text-[10px] font-black uppercase text-slate-400 mb-0.5">Exploración Clínica</span>
                      <p className="leading-relaxed whitespace-pre-wrap">{n.exploracion_clinica}</p>
                    </div>
                  )}

                  <div>
                    <span className="block text-[10px] font-black uppercase text-cyan-700 mb-0.5">Nota Clínica & Evolución</span>
                    <p className="leading-relaxed whitespace-pre-wrap text-slate-800 font-medium">{n.nota}</p>
                  </div>

                  {n.plan_tratamiento && (
                    <div className="bg-cyan-50/50 border border-cyan-100 rounded-xl p-2.5">
                      <span className="block text-[10px] font-black uppercase text-cyan-800 mb-0.5">Plan de Tratamiento</span>
                      <p className="leading-relaxed whitespace-pre-wrap text-cyan-950">{n.plan_tratamiento}</p>
                    </div>
                  )}

                  {/* Attachments */}
                  {n.adjuntos && n.adjuntos.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-2">
                      {n.adjuntos.map((att, idx) => (
                        <a
                          key={idx}
                          href={resolveProtectedMediaUrl(att.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-cyan-50 border border-slate-200 text-xs font-bold text-slate-700"
                        >
                          <Paperclip size={13} className="text-cyan-600" />
                          <span>{att.original_name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
            <div className="px-6 py-4 bg-gradient-to-r from-[#0f4c5c] to-cyan-700 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <FileText size={20} />
                <div>
                  <h3 className="text-sm font-black">
                    {editingId ? 'Editar Nota de Evolución (Dentro de Ventana 24h)' : 'Nueva Nota de Evolución Clínica'}
                  </h3>
                  <p className="text-[11px] text-cyan-100">
                    Paciente: {patient.nombre} ({patient.expediente})
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 hover:bg-white/10 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveNota} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha de Atención *</label>
                  <input
                    type="date"
                    required
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Signos Vitales</label>
                  <input
                    type="text"
                    placeholder="Ej. TA: 100/65 · FC: 82 · Temp: 36.5 °C"
                    value={signosVitales}
                    onChange={(e) => setSignosVitales(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Motivo de Atención</label>
                  <input
                    type="text"
                    placeholder="Ej. Control post-operatorio, dolor en pieza 54..."
                    value={motivoAtencion}
                    onChange={(e) => setMotivoAtencion(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Diagnóstico Presuntivo / Definitivo</label>
                  <input
                    type="text"
                    placeholder="Ej. Caries dentinaria, pulpitis reversible..."
                    value={diagnostico}
                    onChange={(e) => setDiagnostico(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Exploración Clínica Bucodental</label>
                <textarea
                  rows={2}
                  placeholder="Hallazgos intraorales, tejidos blandos, oclusión, pruebas de sensibilidad..."
                  value={exploracionClinica}
                  onChange={(e) => setExploracionClinica(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nota de Evolución y Procedimiento Realizado *</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Describe detalladamente la evolución clínica, anestesia, materiales utilizados e incidentes..."
                  value={notaTexto}
                  onChange={(e) => setNotaTexto(e.target.value)}
                  className="w-full p-3 border border-cyan-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Plan de Tratamiento / Próxima Cita</label>
                <textarea
                  rows={2}
                  placeholder="Indicaciones, seguimiento requerido o tratamiento programado para la siguiente sesión..."
                  value={planTratamiento}
                  onChange={(e) => setPlanTratamiento(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl"
                />
              </div>

              {/* Secure File Attachments */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 flex items-center space-x-1.5">
                    <Paperclip size={14} className="text-cyan-600" />
                    <span>Anexos Clínicos (Radiografías, Fotos, PDF · Máx 50MB)</span>
                  </span>
                  <label className="px-3 py-1.5 bg-white hover:bg-cyan-50 border border-slate-300 rounded-xl font-bold text-cyan-800 cursor-pointer flex items-center space-x-1.5">
                    <Upload size={13} />
                    <span>{uploadingFile ? 'Subiendo...' : 'Adjuntar Archivo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      disabled={uploadingFile}
                      onChange={handleUploadAttachment}
                      className="hidden"
                    />
                  </label>
                </div>

                {adjuntos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {adjuntos.map((att, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold"
                      >
                        <span>{att.original_name}</span>
                        <button
                          type="button"
                          onClick={() => setAdjuntos((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!editingId && (
                <label className="flex items-center space-x-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellarAlGuardar}
                    onChange={(e) => setSellarAlGuardar(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span className="font-bold text-emerald-900">
                    Firmar y Sellar definitivamente al guardar (bloquea edición inmediata NOM-004)
                  </span>
                </label>
              )}

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingFile}
                  className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-white font-black rounded-xl shadow-sm flex items-center space-x-1.5"
                >
                  <Check size={15} />
                  <span>{saving ? 'Guardando...' : editingId ? 'Actualizar Nota' : 'Guardar Nota Clínica'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Logical Void Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <form onSubmit={handleConfirmVoid} className="bg-white max-w-md w-full rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="text-sm font-black text-rose-800 flex items-center space-x-2">
                <Ban size={18} />
                <span>Anulación Lógica NOM-004</span>
              </h4>
              <button type="button" onClick={() => setVoidTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Conforme a la normativa del expediente clínico electrónico, las notas no se eliminan físicamente. La nota del <strong>{voidTarget.fecha}</strong> quedará marcada como <strong>ANULADA</strong> y se registrará en la bitácora de auditoría.
            </p>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Motivo clínico de la anulación *</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Ej. Nota capturada en expediente homónimo / Fe de erratas sustituida por nota aclaratoria..."
                className="w-full p-2.5 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={voiding}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl"
              >
                {voiding ? 'Anulando...' : 'Confirmar Anulación'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
