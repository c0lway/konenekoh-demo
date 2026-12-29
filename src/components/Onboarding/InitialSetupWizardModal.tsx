import React, { useState, useEffect } from 'react';
import {
  Building2, ShieldCheck, Key, Upload, ChevronRight, ChevronLeft,
  CheckCircle2, Sparkles, Lock, Stethoscope, X, Users, Plus, MapPin
} from 'lucide-react';
import { ClinicaConfig, Location, UserAccount, LicenciaStatus, UserRole } from '../../types';
import { api } from '../../services/api';

interface InitialSetupWizardModalProps {
  isOpen: boolean;
  onComplete: () => void;
  initialConfig: ClinicaConfig;
  locations: Location[];
  currentUser: UserAccount;
  licenciaStatus: LicenciaStatus;
  onSaveConfig: (cfg: ClinicaConfig) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenLicencia: () => void;
}

export const InitialSetupWizardModal: React.FC<InitialSetupWizardModalProps> = ({
  isOpen,
  onComplete,
  initialConfig,
  locations,
  currentUser,
  licenciaStatus,
  onSaveConfig,
  onRefreshData,
  onOpenLicencia,
}) => {
  const [step, setStep] = useState<number>(0);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Paso 1: Clínica, Marca & Responsable Sanitario
  const [nombreComercial, setNombreComercial] = useState(initialConfig.nombre_comercial || '');
  const [eslogan, setEslogan] = useState(initialConfig.eslogan || '');
  const [telefono, setTelefono] = useState(initialConfig.telefono || '');
  const [whatsapp, setWhatsapp] = useState(initialConfig.whatsapp || '');
  const [email, setEmail] = useState(initialConfig.email || '');
  const [direccion, setDireccion] = useState(initialConfig.direccion || '');
  const [colorPrimario, setColorPrimario] = useState(initialConfig.color_primario || '#00b4d8');
  const [logotipoUrl, setLogotipoUrl] = useState(initialConfig.logotipo_url || '');
  const [responsableSanitario, setResponsableSanitario] = useState(initialConfig.responsable_sanitario || '');
  const [cedulaProfesional, setCedulaProfesional] = useState(initialConfig.cedula_profesional || '');

  // Paso 2: Sucursales
  const [locList, setLocList] = useState<Location[]>(locations);
  const [mainLocName, setMainLocName] = useState(locations[0]?.nombre || 'Sede Principal');
  const [mainLocCode, setMainLocCode] = useState(locations[0]?.codigo || 'MAT');
  const [newLocName, setNewLocName] = useState('');
  const [newLocCode, setNewLocCode] = useState('');
  const [newLocDir, setNewLocDir] = useState('');
  const [addingLoc, setAddingLoc] = useState(false);

  // Paso 3: Usuarios, Médicos y Asignación de Sucursales
  const [staffList, setStaffList] = useState<UserAccount[]>([]);
  const [staffNombre, setStaffNombre] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRol, setStaffRol] = useState<UserRole>('medico');
  const [staffLocId, setStaffLocId] = useState<number>(locations[0]?.id || 1);
  const [addingUser, setAddingUser] = useState(false);

  // Paso 4: Seguridad del Admin
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setNombreComercial(initialConfig.nombre_comercial || '');
    setEslogan(initialConfig.eslogan || '');
    setTelefono(initialConfig.telefono || '');
    setWhatsapp(initialConfig.whatsapp || '');
    setEmail(initialConfig.email || '');
    setDireccion(initialConfig.direccion || '');
    setColorPrimario(initialConfig.color_primario || '#00b4d8');
    setLogotipoUrl(initialConfig.logotipo_url || '');
    setResponsableSanitario(initialConfig.responsable_sanitario || '');
    setCedulaProfesional(initialConfig.cedula_profesional || '');
    setLocList(locations);
    if (locations[0]) {
      setMainLocName(locations[0].nombre || 'Sede Principal');
      setMainLocCode(locations[0].codigo || 'MAT');
      setStaffLocId(locations[0].id);
    }
    api.getUsuarios().then(setStaffList).catch(() => {});
  }, [isOpen, initialConfig, locations]);

  if (!isOpen) return null;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingLogo(true);
      setErrorMsg(null);
      const uploaded = await api.uploadFile(file, 'clinica_logo');
      setLogotipoUrl(uploaded.url);
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo cargar el logotipo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleAddLocation = async () => {
    if (!newLocName.trim() || !newLocCode.trim()) {
      setErrorMsg('Ingresa nombre y código corto para la nueva sucursal.');
      return;
    }
    try {
      setAddingLoc(true);
      setErrorMsg(null);
      const created = await api.createLocation({
        nombre: newLocName.trim(),
        codigo: newLocCode.trim().toUpperCase().slice(0, 6),
        direccion: newLocDir.trim(),
        telefono: telefono.trim(),
        color: '#2ec4b6',
      });
      setLocList((prev) => [...prev, created]);
      setNewLocName('');
      setNewLocCode('');
      setNewLocDir('');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo crear la sucursal.');
    } finally {
      setAddingLoc(false);
    }
  };

  const handleAddStaffUser = async () => {
    if (!staffNombre.trim() || !staffUsername.trim() || !staffPassword.trim()) {
      setErrorMsg('Completa nombre, usuario y contraseña para agregar al integrante.');
      return;
    }
    try {
      setAddingUser(true);
      setErrorMsg(null);
      let linkedDocId: number | null = null;
      if (staffRol === 'medico') {
        const doc = await api.createDoctor({
          nombre: staffNombre.trim(),
          location_id: Number(staffLocId),
          especialidad: 'Odontología General',
          activo: 1,
        });
        linkedDocId = doc.id;
      }
      const createdUser = await api.createUsuario({
        nombre: staffNombre.trim(),
        username: staffUsername.trim().toLowerCase(),
        password: staffPassword.trim(),
        rol: staffRol,
        location_id: staffRol === 'admin' ? 1 : Number(staffLocId),
        doctor_id: linkedDocId,
      });
      setStaffList((prev) => [...prev, createdUser]);
      setStaffNombre('');
      setStaffUsername('');
      setStaffPassword('');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo crear el usuario.');
    } finally {
      setAddingUser(false);
    }
  };

  const handleFinish = async () => {
    setErrorMsg(null);
    if (!nombreComercial.trim()) {
      setErrorMsg('El nombre comercial de la clínica es obligatorio.');
      setStep(0);
      return;
    }
    if (newPassword.trim()) {
      if (newPassword.trim().length < 6) {
        setErrorMsg('La nueva contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }
    }

    try {
      setSaving(true);
      await onSaveConfig({
        ...initialConfig,
        nombre_comercial: nombreComercial.trim(),
        eslogan: eslogan.trim(),
        telefono: telefono.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        direccion: direccion.trim(),
        color_primario: colorPrimario,
        logotipo_url: logotipoUrl,
        responsable_sanitario: responsableSanitario.trim(),
        cedula_profesional: cedulaProfesional.trim(),
      });

      if (locList[0] && (mainLocName.trim() || mainLocCode.trim())) {
        await api.updateLocation(locList[0].id, {
          nombre: mainLocName.trim() || locList[0].nombre,
          codigo: (mainLocCode.trim() || locList[0].codigo).toUpperCase().slice(0, 6),
          direccion: direccion.trim() || locList[0].direccion,
          telefono: telefono.trim() || locList[0].telefono,
        });
      }

      if (newPassword.trim()) {
        await api.updateUsuario(currentUser.id, { password: newPassword.trim() });
      }

      await onRefreshData();
      onComplete();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al guardar la configuración inicial.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-cyan-100 overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0f4c5c] via-[#0077b6] to-[#00b4d8] px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center">
              <Sparkles size={18} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight">
                Configuración Inicial de tu Clínica
              </h2>
              <p className="text-[11px] text-cyan-100 font-semibold">
                Paso {step + 1} de 4 • Configura sucursales, equipo y seguridad antes del Tour
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="p-1.5 rounded-xl hover:bg-white/20 text-white/80"
            title="Omitir e ir al Tour"
          >
            <X size={16} />
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-4 bg-slate-50 border-b border-slate-200 text-[11px] font-black">
          {[
            { icon: <Building2 size={13} />, label: '1. Clínica' },
            { icon: <MapPin size={13} />, label: '2. Sucursales' },
            { icon: <Users size={13} />, label: '3. Equipo y Sedes' },
            { icon: <ShieldCheck size={13} />, label: '4. Seguridad' },
          ].map((item, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i)}
              className={`py-2.5 px-2 flex items-center justify-center space-x-1 border-b-2 transition-colors ${
                step === i ? 'border-[#00b4d8] text-[#0077b6] bg-white' : 'border-transparent text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl font-bold">
              ⚠️ {errorMsg}
            </div>
          )}

          {step === 0 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nombre Comercial de la Clínica *</label>
                  <input value={nombreComercial} onChange={(e) => setNombreComercial(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Eslogan o Especialidad</label>
                  <input value={eslogan} onChange={(e) => setEslogan(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Responsable Sanitario</label>
                  <input value={responsableSanitario} onChange={(e) => setResponsableSanitario(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cédula Profesional</label>
                  <input value={cedulaProfesional} onChange={(e) => setCedulaProfesional(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Teléfono</label>
                  <input value={telefono} onChange={(e) => setTelefono(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Correo Oficial</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Dirección Matriz</label>
                <input value={direccion} onChange={(e) => setDireccion(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
              </div>
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-2xl p-3">
                <div className="flex items-center space-x-3">
                  {logotipoUrl ? (
                    <img src={logotipoUrl} alt="Logo" className="w-10 h-10 rounded-xl object-contain bg-white border p-1" />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center font-black">KK</div>
                  )}
                  <span className="font-bold text-slate-700">Logotipo Oficial</span>
                </div>
                <label className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl font-bold cursor-pointer flex items-center space-x-1.5">
                  <Upload size={13} />
                  <span>{uploadingLogo ? 'Subiendo...' : 'Subir Logo'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="bg-cyan-50/70 border border-cyan-200 rounded-2xl p-3 text-cyan-900">
                Configura el nombre de tu sede principal y agrega sucursales adicionales si tu clínica cuenta con más de un consultorio.
              </div>

              <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Nombre Sede Principal</label>
                  <input value={mainLocName} onChange={(e) => setMainLocName(e.target.value)} className="w-full p-2 bg-white border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Código</label>
                  <input value={mainLocCode} onChange={(e) => setMainLocCode(e.target.value.toUpperCase())} maxLength={6} className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold uppercase" />
                </div>
              </div>

              {locList.length > 1 && (
                <div className="space-y-1.5">
                  <p className="font-bold text-slate-600">Sucursales registradas ({locList.length}):</p>
                  <div className="flex flex-wrap gap-2">
                    {locList.map((l) => (
                      <span key={l.id} className="px-3 py-1 bg-white border border-slate-200 rounded-xl font-bold text-slate-700">
                        📍 {l.nombre} ({l.codigo})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 space-y-2.5">
                <p className="font-black text-slate-800">+ Agregar Sucursal Adicional (Opcional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={newLocName} onChange={(e) => setNewLocName(e.target.value)} placeholder="Nombre (ej. Sucursal Norte)" className="p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                  <input value={newLocCode} onChange={(e) => setNewLocCode(e.target.value.toUpperCase())} maxLength={6} placeholder="Código (ej. NTE)" className="p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono uppercase" />
                  <input value={newLocDir} onChange={(e) => setNewLocDir(e.target.value)} placeholder="Dirección (opcional)" className="p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <button type="button" disabled={addingLoc} onClick={handleAddLocation} className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl inline-flex items-center space-x-1.5">
                  <Plus size={14} />
                  <span>{addingLoc ? 'Creando...' : 'Agregar Sucursal'}</span>
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="bg-teal-50 border border-teal-200 rounded-2xl p-3 text-teal-900">
                <strong>Nota multi-sucursal:</strong> Los perfiles <strong>Administrador / Médico Administrador</strong> tienen acceso automático a <strong>todas las sucursales</strong>. Aquí puedes dar de alta a los médicos y recepción asignando su sede principal.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <input value={staffNombre} onChange={(e) => setStaffNombre(e.target.value)} placeholder="Nombre completo (ej. Dra. Sofía Ruiz)" className="p-2 bg-white border border-slate-300 rounded-xl" />
                <input value={staffUsername} onChange={(e) => setStaffUsername(e.target.value)} placeholder="Usuario login (ej. dra.sofia)" className="p-2 bg-white border border-slate-300 rounded-xl font-mono" />
                <input type="password" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} placeholder="Contraseña de acceso" className="p-2 bg-white border border-slate-300 rounded-xl" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={staffRol} onChange={(e) => setStaffRol(e.target.value as UserRole)} className="p-2 bg-white border border-slate-300 rounded-xl font-bold">
                    <option value="medico">🩺 Médico</option>
                    <option value="recepcion">📋 Recepción</option>
                    <option value="admin">👑 Admin (Todas)</option>
                  </select>
                  <select
                    disabled={staffRol === 'admin'}
                    value={staffLocId}
                    onChange={(e) => setStaffLocId(Number(e.target.value))}
                    className="p-2 bg-white border border-slate-300 rounded-xl disabled:bg-slate-100"
                  >
                    {locList.map((l) => (
                      <option key={l.id} value={l.id}>{l.codigo} - {l.nombre}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <button type="button" disabled={addingUser} onClick={handleAddStaffUser} className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl inline-flex items-center space-x-1.5">
                    <Plus size={14} />
                    <span>{addingUser ? 'Registrando...' : 'Agregar Integrante al Equipo'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-slate-600">Usuarios configurados en la clínica ({staffList.length}):</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {staffList.map((u) => (
                    <div key={u.id} className="p-2.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
                      <div>
                        <p className="font-bold text-slate-800">{u.nombre}</p>
                        <p className="text-[10px] font-mono text-slate-500">@{u.username} • {u.rol === 'admin' ? 'Todas las sedes' : (u.location_nombre || 'Sede asignada')}</p>
                      </div>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase">{u.rol}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-amber-900 flex items-start space-x-2.5">
                <Lock size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-black block">Seguridad de tu Cuenta de Administrador ({currentUser.username})</span>
                  <span>Reemplaza la contraseña inicial por una clave privada de al menos 6 caracteres.</span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nueva Contraseña (Opcional)</label>
                  <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Dejar vacío para conservar actual" className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Confirmar Contraseña</label>
                  <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repite la contraseña" className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <Key size={18} className="text-cyan-600 shrink-0" />
                  <div>
                    <p className="font-black text-slate-800">
                      Licencia: {licenciaStatus.valid && !licenciaStatus.expired ? `Activa (${licenciaStatus.tipo})` : 'Modo Consulta'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {licenciaStatus.fecha_expiracion ? `Vigencia hasta ${licenciaStatus.fecha_expiracion}` : 'Activa tu clave KK2... cuando estés listo.'}
                    </p>
                  </div>
                </div>
                <button type="button" onClick={onOpenLicencia} className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl font-bold text-slate-700">
                  Activar Clave
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button type="button" onClick={onComplete} className="text-xs font-bold text-slate-500 hover:text-slate-800">
            Omitir e ir al Tour
          </button>
          <div className="flex items-center space-x-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl flex items-center space-x-1">
                <ChevronLeft size={14} />
                <span>Anterior</span>
              </button>
            )}
            {step < 3 ? (
              <button type="button" onClick={() => setStep((s) => Math.min(3, s + 1))} className="px-5 py-2 bg-[#0077b6] hover:bg-[#023e8a] text-white font-black text-xs rounded-xl shadow-sm flex items-center space-x-1">
                <span>Siguiente</span>
                <ChevronRight size={14} />
              </button>
            ) : (
              <button type="button" disabled={saving} onClick={handleFinish} className="px-5 py-2 bg-gradient-to-r from-[#10b981] to-[#059669] text-white font-black text-xs rounded-xl shadow-sm flex items-center space-x-1.5 disabled:opacity-50">
                <CheckCircle2 size={14} />
                <span>{saving ? 'Guardando...' : 'Guardar y Comenzar Tour'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
