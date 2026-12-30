import React, { useState, useEffect } from 'react';
import { ClinicaConfig, LicenciaStatus, Location, Doctor, UserAccount, UserRole } from '../../types';
import { api } from '../../services/api';
import { toast, confirmAction } from '../UI/FeedbackProvider';
import { KonenekohIsotipo, hasCustomClinicLogo } from '../UI/KonenekohIsotipo';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  WHATSAPP_TEMPLATE_DEFINITIONS,
  renderWhatsAppTemplate,
  WhatsAppTemplateKey,
} from '../../utils/whatsappTemplates';
import { 
  X, Building2, Image as ImageIcon, MapPin, Phone, Mail, Globe, 
  FileBadge, ShieldCheck, Check, Upload, Palette, AlertCircle, Eye, FileText,
  CalendarSync, Stethoscope, Copy, CheckCheck, ExternalLink, Download, Plus, 
  Trash2, Edit2, Users, Award, Sparkles, Clock, Key, Lock, Power, Unlock,
  MessageSquare, RotateCcw
} from 'lucide-react';

interface ConfiguracionClinicaModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialConfig: ClinicaConfig;
  onSaveConfig: (updated: ClinicaConfig) => Promise<void>;
  licenciaStatus?: LicenciaStatus;
  onOpenLicencia?: () => void;
  locations?: Location[];
  onDoctorsUpdated?: () => void;
  onEditDoctorMembrete?: (doc: Doctor) => void;
  onOpenTour?: () => void;
}

export const ConfiguracionClinicaModal: React.FC<ConfiguracionClinicaModalProps> = ({
  isOpen,
  onClose,
  initialConfig,
  onSaveConfig,
  licenciaStatus,
  onOpenLicencia,
  locations = [],
  onDoctorsUpdated,
  onEditDoctorMembrete,
  onOpenTour,
}) => {
  const [formData, setFormData] = useState<ClinicaConfig>(initialConfig);
  const [activeTab, setActiveTab] = useState<'general' | 'contacto' | 'legal' | 'pie_notas' | 'whatsapp' | 'calendar' | 'doctores' | 'usuarios' | 'preview'>('general');
  const [saving, setSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);

  // Doctors State
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState<boolean>(false);
  const [showDoctorModal, setShowDoctorModal] = useState<boolean>(false);
  const [editingDoctorId, setEditingDoctorId] = useState<number | null>(null);
  const [docNombre, setDocNombre] = useState<string>('');
  const [docEspecialidad, setDocEspecialidad] = useState<string>('');
  const [docCedula, setDocCedula] = useState<string>('');
  const [docRegistroSsa, setDocRegistroSsa] = useState<string>('');
  const [docSillon, setDocSillon] = useState<string>('Sillón 1 (Pediatría)');
  const [docLocationId, setDocLocationId] = useState<number>(locations[0]?.id || 1);
  const [docTelefono, setDocTelefono] = useState<string>('');
  const [docWhatsapp, setDocWhatsapp] = useState<string>('');
  const [docEmail, setDocEmail] = useState<string>('');
  const [docTarifa, setDocTarifa] = useState<string>('$600 - $1,200');
  const [docHorario, setDocHorario] = useState<string>('Lunes a Sábado · 09:00 - 18:00');
  const [docFoto, setDocFoto] = useState<string>('');
  const [docActivo, setDocActivo] = useState<number>(1);
  const [docUsername, setDocUsername] = useState<string>('');
  const [docPassword, setDocPassword] = useState<string>('1234');
  const [savingDoc, setSavingDoc] = useState<boolean>(false);
  const [doctorError, setDoctorError] = useState<string | null>(null);

  // Users / Auth Roles State
  const [usuarios, setUsuarios] = useState<UserAccount[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [showUserModal, setShowUserModal] = useState<boolean>(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [userUsername, setUserUsername] = useState<string>('');
  const [userNombre, setUserNombre] = useState<string>('');
  const [userEmail, setUserEmail] = useState<string>('');
  const [userPassword, setUserPassword] = useState<string>('');
  const [userRol, setUserRol] = useState<UserRole>('recepcion');
  const [userDoctorId, setUserDoctorId] = useState<number | ''>('');
  const [userLocationId, setUserLocationId] = useState<number>(locations[0]?.id || 1);
  const [savingUser, setSavingUser] = useState<boolean>(false);
  const [userError, setUserError] = useState<string | null>(null);

  // Calendar Sync State
  const [syncDoctorFilter, setSyncDoctorFilter] = useState<string>('all');
  const [syncCopied, setSyncCopied] = useState<boolean>(false);
  const [rotatingCalendarToken, setRotatingCalendarToken] = useState<boolean>(false);

  const handleRotateCalendarToken = async () => {
    const ok = await confirmAction({
      title: 'Regenerar enlace de calendario',
      message: '¿Regenerar el token del feed iCalendar? Los enlaces anteriores dejarán de funcionar por seguridad.',
      confirmLabel: 'Regenerar',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    try {
      setRotatingCalendarToken(true);
      const res = await api.rotateCalendarFeedToken();
      handleChange('calendar_feed_token', res.calendar_feed_token);
      setSyncCopied(false);
      toast.success('Token del calendario regenerado.');
    } catch (err: any) {
      toast.error(err.message || 'No se pudo rotar el token del calendario.');
    } finally {
      setRotatingCalendarToken(false);
    }
  };

  useEffect(() => {
    setFormData(initialConfig);
  }, [initialConfig, isOpen]);

  useEffect(() => {
    if (isOpen) {
      loadDoctorsList();
      loadUsersList();
    }
  }, [isOpen]);

  const loadDoctorsList = async () => {
    try {
      setLoadingDoctors(true);
      const data = await api.getDoctors();
      setDoctors(data);
    } catch (err) {
      console.error('Error al cargar médicos:', err);
    } finally {
      setLoadingDoctors(false);
    }
  };

  const loadUsersList = async () => {
    try {
      setLoadingUsers(true);
      const data = await api.getUsuarios();
      setUsuarios(data);
    } catch (err) {
      console.error('Error al cargar usuarios:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleOpenNewUser = () => {
    setEditingUserId(null);
    setUserUsername('');
    setUserNombre('');
    setUserEmail('');
    setUserPassword('');
    setUserRol('recepcion');
    setUserDoctorId('');
    setUserLocationId(locations[0]?.id || 1);
    setUserError(null);
    setShowUserModal(true);
  };

  const handleEditUser = (u: UserAccount) => {
    setEditingUserId(u.id);
    setUserUsername(u.username);
    setUserNombre(u.nombre);
    setUserEmail(u.email || '');
    setUserPassword('');
    setUserRol(u.rol);
    setUserDoctorId(u.doctor_id || '');
    setUserLocationId(u.location_id || locations[0]?.id || 1);
    setUserError(null);
    setShowUserModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userUsername.trim() || !userNombre.trim()) {
      setUserError('El usuario y el nombre completo son obligatorios.');
      return;
    }
    if (!editingUserId && !userPassword.trim()) {
      setUserError('Asigna una contraseña inicial para el nuevo usuario.');
      return;
    }

    try {
      setSavingUser(true);
      setUserError(null);
      const linkedDocId = userRol === 'medico' && userDoctorId ? Number(userDoctorId) : null;
      if (editingUserId) {
        await api.updateUsuario(editingUserId, {
          username: userUsername.trim().toLowerCase(),
          nombre: userNombre.trim(),
          email: userEmail.trim(),
          rol: userRol,
          doctor_id: linkedDocId,
          location_id: Number(userLocationId),
          password: userPassword.trim() ? userPassword.trim() : undefined,
        });
      } else {
        await api.createUsuario({
          username: userUsername.trim().toLowerCase(),
          nombre: userNombre.trim(),
          email: userEmail.trim(),
          rol: userRol,
          doctor_id: linkedDocId,
          location_id: Number(userLocationId),
          password: userPassword.trim(),
        });
      }
      setShowUserModal(false);
      await Promise.all([loadUsersList(), loadDoctorsList()]);
    } catch (err: any) {
      setUserError(err.message || 'Error al guardar cuenta de usuario.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserStatus = async (u: UserAccount) => {
    const activeAdmins = usuarios.filter((usr) => usr.rol === 'admin' && usr.activo === 1).length;
    if (u.activo === 1 && u.rol === 'admin' && activeAdmins <= 1) {
      toast.warning('No se puede bloquear al único Administrador activo del sistema.');
      return;
    }
    const nextActivo = u.activo === 1 ? 0 : 1;
    const msg = nextActivo === 0
      ? `¿Bloquear y desactivar el acceso de "${u.nombre}"? No podrá iniciar sesión hasta que lo reactives.`
      : `¿Reactivar el acceso al sistema para "${u.nombre}"?`;
    const ok = await confirmAction({
      title: nextActivo === 0 ? 'Bloquear usuario' : 'Reactivar usuario',
      message: msg,
      confirmLabel: nextActivo === 0 ? 'Bloquear' : 'Reactivar',
      tone: nextActivo === 0 ? 'warning' : 'primary',
    });
    if (!ok) return;
    try {
      await api.updateUsuario(u.id, { activo: nextActivo });
      await Promise.all([loadUsersList(), loadDoctorsList()]);
      if (onDoctorsUpdated) onDoctorsUpdated();
    } catch (err: any) {
      toast.error(err.message || 'Error al cambiar estatus del usuario.');
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    const activeAdmins = usuarios.filter((usr) => usr.rol === 'admin' && usr.activo === 1).length;
    if (u.rol === 'admin' && u.activo === 1 && activeAdmins <= 1) {
      toast.warning('No puedes eliminar al único Administrador activo del sistema.');
      return;
    }
    const ok = await confirmAction({
      title: 'Eliminar usuario',
      message: `¿Eliminar definitivamente la cuenta de acceso "${u.nombre}" (@${u.username})?`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteUsuario(u.id);
      toast.success('Usuario eliminado correctamente.');
      await Promise.all([loadUsersList(), loadDoctorsList()]);
      if (onDoctorsUpdated) onDoctorsUpdated();
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar usuario.');
    }
  };

  if (!isOpen) return null;

  const activeDoctorsCount = doctors.filter(d => d.activo === 1).length;
  const maxAllowed = licenciaStatus?.max_medicos || (licenciaStatus?.addon_multi_medicos ? 10 : 1);
  const hasReachedLimit = activeDoctorsCount >= maxAllowed;

  const handleChange = (field: keyof ClinicaConfig, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setSavedSuccess(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.warning('La imagen seleccionada supera los 3MB. Por favor elige una imagen más ligera.');
      return;
    }
    try {
      setUploadingLogo(true);
      const uploaded = await api.uploadFile(file, 'clinica_logo');
      handleChange('logotipo_url', uploaded.url);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo cargar el logotipo.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await onSaveConfig(formData);
      setSavedSuccess(true);
      setTimeout(() => {
        setSavedSuccess(false);
      }, 3000);
    } catch (err) {
      console.error('Error al guardar configuración:', err);
      toast.error('Hubo un error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenNewDoctorModal = () => {
    if (hasReachedLimit) {
      toast.warning(`Has alcanzado el límite de médicos activos incluidos en tu licencia actual (${maxAllowed} médico activo). Activa el Adicional Multi-Médicos en Licencia & Facturación o desactiva un perfil inactivo.`);
      if (onOpenLicencia) onOpenLicencia();
      return;
    }
    setEditingDoctorId(null);
    setDocNombre('');
    setDocEspecialidad('');
    setDocCedula('');
    setDocRegistroSsa('');
    setDocSillon('Sillón 1 (Pediatría)');
    setDocLocationId(locations[0]?.id || 1);
    setDocTelefono('');
    setDocWhatsapp('');
    setDocEmail('');
    setDocTarifa('$600 - $1,200');
    setDocHorario('Lunes a Sábado · 09:00 - 18:00');
    setDocFoto('https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300');
    setDocActivo(1);
    setDocUsername('');
    setDocPassword('1234');
    setDoctorError(null);
    setShowDoctorModal(true);
  };

  const handleEditDoctor = (doc: Doctor) => {
    setEditingDoctorId(doc.id);
    setDocNombre(doc.nombre);
    setDocEspecialidad(doc.especialidad);
    setDocCedula(doc.cedula || '');
    setDocRegistroSsa(doc.registro_ssa || '');
    setDocSillon(doc.sillon || 'Sillón 1');
    setDocLocationId(doc.location_id || locations[0]?.id || 1);
    setDocTelefono(doc.telefono || '');
    setDocWhatsapp(doc.whatsapp || '');
    setDocEmail(doc.email || '');
    setDocTarifa(doc.tarifa || '$600 - $1,200');
    setDocHorario(doc.horario || 'Lunes a Sábado · 09:00 - 18:00');
    setDocFoto(doc.foto || '');
    setDocActivo(doc.activo ?? 1);
    setDocUsername(doc.username || '');
    setDocPassword('');
    setDoctorError(null);
    setShowDoctorModal(true);
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docNombre.trim() || !docEspecialidad.trim()) {
      setDoctorError('Nombre y especialidad son campos obligatorios.');
      return;
    }

    try {
      setSavingDoc(true);
      setDoctorError(null);

      const payload: Partial<Doctor> & { username?: string; password?: string } = {
        nombre: docNombre.trim(),
        especialidad: docEspecialidad.trim(),
        cedula: docCedula.trim(),
        registro_ssa: docRegistroSsa.trim(),
        sillon: docSillon.trim(),
        location_id: Number(docLocationId),
        telefono: docTelefono.trim(),
        whatsapp: docWhatsapp.trim(),
        email: docEmail.trim(),
        tarifa: docTarifa.trim(),
        horario: docHorario.trim(),
        foto: docFoto.trim(),
        activo: docActivo,
      };

      if (editingDoctorId) {
        await api.updateDoctor(editingDoctorId, payload);
      } else {
        if (docUsername.trim()) {
          payload.username = docUsername.trim().toLowerCase();
          payload.password = docPassword.trim() || '1234';
        }
        await api.createDoctor(payload);
      }

      setShowDoctorModal(false);
      await Promise.all([loadDoctorsList(), loadUsersList()]);
      if (onDoctorsUpdated) onDoctorsUpdated();
    } catch (err: any) {
      console.error('Error al guardar médico:', err);
      setDoctorError(err.message || 'Error al guardar el especialista.');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleToggleDoctorStatus = async (doc: Doctor) => {
    const nextActivo = doc.activo === 1 ? 0 : 1;
    const actionLabel = nextActivo === 0
      ? `¿Desactivar a ${doc.nombre}? Esto bloqueará inmediatamente su acceso de inicio de sesión al sistema y no aparecerá disponible en las agendas nuevas.`
      : `¿Activar nuevamente el perfil y acceso de ${doc.nombre}?`;

    const ok = await confirmAction({
      title: nextActivo === 0 ? 'Desactivar especialista' : 'Activar especialista',
      message: actionLabel,
      confirmLabel: nextActivo === 0 ? 'Desactivar' : 'Activar',
      tone: nextActivo === 0 ? 'warning' : 'primary',
    });
    if (!ok) return;

    try {
      await api.toggleDoctorStatus(doc.id, nextActivo);
      await Promise.all([loadDoctorsList(), loadUsersList()]);
      if (onDoctorsUpdated) onDoctorsUpdated();
    } catch (err: any) {
      toast.error(err.message || 'No se pudo cambiar el estatus del médico.');
    }
  };

  const handleDeleteDoctor = async (id: number, nombre: string) => {
    const ok = await confirmAction({
      title: 'Eliminar especialista',
      message: `¿Estás seguro de que deseas eliminar permanentemente al especialista "${nombre}"? (Recomendado: usar Desactivar/Bloquear si solo deseas suspender su acceso).`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteDoctor(id);
      toast.success('Especialista eliminado.');
      await Promise.all([loadDoctorsList(), loadUsersList()]);
      if (onDoctorsUpdated) onDoctorsUpdated();
    } catch (err: any) {
      console.error('Error al eliminar médico:', err);
      toast.error(err.message || 'Error al eliminar el médico.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-100">
        
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-cyan-600 via-teal-600 to-cyan-700 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/20 rounded-2xl backdrop-blur-md">
              <Building2 size={24} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">Personalización de Clínica & Membretes</h2>
              <p className="text-xs text-cyan-100 font-medium">
                Logotipo, membrete oficial para recetas, presupuestos y datos institucionales
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            {onOpenTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTour();
                }}
                className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white text-xs font-bold rounded-xl transition-colors flex items-center space-x-1.5"
                title="Ver Tour Guiado de la Aplicación"
              >
                <Sparkles size={14} />
                <span>Ver Tour</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex shrink-0 border-b border-slate-200 bg-slate-50 px-4 sm:px-6 gap-1.5 sm:gap-2 pt-3 overflow-x-auto text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'general'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <ImageIcon size={15} />
            <span>Marca & Logotipo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('contacto')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'contacto'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <MapPin size={15} />
            <span>Dirección & Contacto</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('legal')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'legal'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <FileBadge size={15} />
            <span>Médico & Cédulas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pie_notas')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'pie_notas'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <FileText size={15} />
            <span>Pie de Impresión</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'whatsapp'
                ? 'bg-white text-emerald-700 border-emerald-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <MessageSquare size={15} />
            <span>Mensajes WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'calendar'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <CalendarSync size={15} />
            <span>Google Calendar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('doctores')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'doctores'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <Stethoscope size={15} />
            <span>Médicos & Consultorios</span>
            <span className="text-[10px] px-1.5 py-0.5 bg-cyan-100 text-cyan-800 rounded-full font-black">
              {doctors.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('usuarios')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'usuarios'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <Key size={15} />
            <span>Usuarios & Accesos</span>
            <span className="text-[10px] px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded-full font-black">
              {usuarios.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'preview'
                ? 'bg-white text-cyan-700 border-cyan-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 border-transparent'
            }`}
          >
            <Eye size={15} />
            <span>Vista Previa Membrete</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* TAB 1: MARCA & LOGO */}
          {activeTab === 'general' && (
            <div className="space-y-6 animate-in fade-in">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
                
                {/* Logo Box & Upload */}
                <div className="md:col-span-1 bg-slate-50 p-5 rounded-2xl border border-slate-200 flex flex-col items-center text-center space-y-3">
                  <span className="text-xs font-black uppercase text-slate-500 tracking-wider">Logotipo Actual</span>
                  
                  <div className="w-36 h-36 rounded-2xl bg-white border-2 border-dashed border-cyan-300 p-2 flex items-center justify-center overflow-hidden shadow-inner group relative">
                    {hasCustomClinicLogo(formData.logotipo_url) ? (
                      <img
                        src={formData.logotipo_url}
                        alt="Logotipo de la clínica"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <KonenekohIsotipo
                        variant="badge"
                        primaryColor={formData.color_primario}
                        className="w-24 h-24"
                        title="Isotipo KoneneKoh"
                      />
                    )}
                  </div>

                  <label className="cursor-pointer w-full inline-flex items-center justify-center space-x-2 py-2 px-3 bg-cyan-50 hover:bg-cyan-100 text-cyan-700 font-bold text-xs rounded-xl border border-cyan-200 transition-colors">
                    <Upload size={14} />
                    <span>{uploadingLogo ? 'Subiendo archivo...' : 'Subir imagen local'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingLogo}
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    PNG, JPG o WEBP seguro (validación binaria). Máximo 3MB.
                  </p>
                </div>

                {/* Brand details */}
                <div className="md:col-span-2 space-y-4">
                  <div>
                    <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                      Nombre Comercial de la Clínica *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.nombre_comercial}
                      onChange={(e) => handleChange('nombre_comercial', e.target.value)}
                      placeholder="Ej. KoneneKoh Smile Maker"
                      className="w-full text-sm font-semibold px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                      Eslogan / Subtítulo Institucional
                    </label>
                    <input
                      type="text"
                      value={formData.eslogan || ''}
                      onChange={(e) => handleChange('eslogan', e.target.value)}
                      placeholder="Ej. Odontopediatría & Ortodoncia Especializada"
                      className="w-full text-sm px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                      URL directa del Logotipo (Opcional)
                    </label>
                    <input
                      type="url"
                      value={formData.logotipo_url || ''}
                      onChange={(e) => handleChange('logotipo_url', e.target.value)}
                      placeholder="https://tudominio.com/logo.png"
                      className="w-full text-xs font-mono px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Color Primario de Marca
                      </label>
                      <div className="flex items-center space-x-2">
                        <input
                          type="color"
                          value={formData.color_primario || '#06b6d4'}
                          onChange={(e) => handleChange('color_primario', e.target.value)}
                          className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
                        />
                        <span className="text-xs font-mono text-slate-600 uppercase">
                          {formData.color_primario || '#06b6d4'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Color Secundario
                      </label>
                      <div className="flex items-center space-x-2">
                        <input
                          type="color"
                          value={formData.color_secundario || '#2ec4b6'}
                          onChange={(e) => handleChange('color_secundario', e.target.value)}
                          className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
                        />
                        <span className="text-xs font-mono text-slate-600 uppercase">
                          {formData.color_secundario || '#2ec4b6'}
                        </span>
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DIRECCION & CONTACTO */}
          {activeTab === 'contacto' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="bg-cyan-50/60 p-3.5 rounded-2xl border border-cyan-100 flex items-start space-x-3 text-cyan-900 text-xs">
                <MapPin size={18} className="text-cyan-600 mt-0.5 flex-shrink-0" />
                <p>
                  Estos datos de ubicación y contacto se incluirán automáticamente en el membrete superior de todas las 
                  <strong> recetas médicas</strong> y <strong>presupuestos odontológicos impresos o exportados a PDF</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                  Dirección Completa de la Clínica / Matriz *
                </label>
                <textarea
                  rows={2}
                  required
                  value={formData.direccion || ''}
                  onChange={(e) => handleChange('direccion', e.target.value)}
                  placeholder="Calle, número, colonia, código postal, municipio y estado"
                  className="w-full text-sm p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center">
                    <Phone size={14} className="mr-1 text-slate-400" />
                    <span>Teléfono Fijo de Consultorio</span>
                  </label>
                  <input
                    type="text"
                    value={formData.telefono || ''}
                    onChange={(e) => handleChange('telefono', e.target.value)}
                    placeholder="55 6969 3576"
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center">
                    <Phone size={14} className="mr-1 text-emerald-500" />
                    <span>WhatsApp de Citas & Urgencias</span>
                  </label>
                  <input
                    type="text"
                    value={formData.whatsapp || ''}
                    onChange={(e) => handleChange('whatsapp', e.target.value)}
                    placeholder="55 6969 3576"
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center">
                    <Mail size={14} className="mr-1 text-slate-400" />
                    <span>Correo Electrónico Institucional</span>
                  </label>
                  <input
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => handleChange('email', e.target.value)}
                    placeholder="coldway@hotmail.com"
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center">
                    <Globe size={14} className="mr-1 text-slate-400" />
                    <span>Sitio Web Oficial</span>
                  </label>
                  <input
                    type="text"
                    value={formData.sitio_web || ''}
                    onChange={(e) => handleChange('sitio_web', e.target.value)}
                    placeholder="www.konenekoh.com"
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LEGAL & CEDULAS */}
          {activeTab === 'legal' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="bg-amber-50/70 p-3.5 rounded-2xl border border-amber-200 flex items-start space-x-3 text-amber-900 text-xs">
                <ShieldCheck size={18} className="text-amber-600 mt-0.5 flex-shrink-0" />
                <p>
                  Requisitos normativos para recetas y expedientes odontológicos en México (NOM-004-SSA3-2012 y COFEPRIS):
                  deben exhibir nombre completo del odontólogo tratante o responsable, cédula profesional legalmente expedida y datos de la institución educativa.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                    Médico Odontólogo / Responsable Sanitario *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.responsable_sanitario || ''}
                    onChange={(e) => handleChange('responsable_sanitario', e.target.value)}
                    placeholder="Ej. Dra. Rebeca Aguilar Ramos"
                    className="w-full text-sm font-semibold px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                    Cédula Profesional & Especialidad *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.cedula_profesional || ''}
                    onChange={(e) => handleChange('cedula_profesional', e.target.value)}
                    placeholder="Ej. Céd. Prof. 8472910 UNAM / Esp. 129384"
                    className="w-full text-sm font-semibold px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Registro Sanitario S.S.A. / COFEPRIS (Opcional)
                  </label>
                  <input
                    type="text"
                    value={formData.registro_ssa || ''}
                    onChange={(e) => handleChange('registro_ssa', e.target.value)}
                    placeholder="Ej. Reg. S.S.A. 20-045-QRO"
                    className="w-full text-sm px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    R.F.C. Fiscal de la Clínica (Opcional)
                  </label>
                  <input
                    type="text"
                    value={formData.rfc || ''}
                    onChange={(e) => handleChange('rfc', e.target.value)}
                    placeholder="Ej. KSM190520ABC"
                    className="w-full text-sm uppercase px-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PIE DE PAGINA / NOTAS */}
          {activeTab === 'pie_notas' && (
            <div className="space-y-5 animate-in fade-in">
              <div>
                <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                  Nota o Términos al Pie de los Presupuestos
                </label>
                <textarea
                  rows={3}
                  value={formData.nota_pie_presupuesto || ''}
                  onChange={(e) => handleChange('nota_pie_presupuesto', e.target.value)}
                  placeholder="Vigencia del presupuesto, políticas de anticipo, vigencia de materiales, etc."
                  className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Aparecerá en el bloque inferior de las cotizaciones impresas con las firmas de aceptación.
                </p>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                  Nota / Advertencia al Pie de las Recetas Médicas
                </label>
                <textarea
                  rows={3}
                  value={formData.nota_pie_receta || ''}
                  onChange={(e) => handleChange('nota_pie_receta', e.target.value)}
                  placeholder="En caso de reacción adversa suspender y reportar inmediatamente, etc."
                  className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Aparecerá impreso al pie de la receta médica oficial al lado de la firma y cédula profesional.
                </p>
              </div>
            </div>
          )}

          {/* TAB 4B: MENSAJES WHATSAPP PERSONALIZABLES */}
          {activeTab === 'whatsapp' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 flex items-start space-x-3 text-emerald-950 text-xs">
                <MessageSquare size={18} className="text-emerald-600 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-bold">Personaliza los textos que tu clínica envía por WhatsApp</p>
                  <p className="text-emerald-800 leading-relaxed">
                    Haz clic en las etiquetas de variables (por ejemplo <code className="px-1.5 py-0.5 bg-white rounded border border-emerald-200 font-mono text-[11px]">{'{paciente}'}</code> o <code className="px-1.5 py-0.5 bg-white rounded border border-emerald-200 font-mono text-[11px]">{'{hora}'}</code>) para insertarlas automáticamente con los datos reales de cada paciente, cita o presupuesto.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5">
                {WHATSAPP_TEMPLATE_DEFINITIONS.map((def) => {
                  const rawVal = formData[def.key] !== undefined && formData[def.key] !== null
                    ? String(formData[def.key])
                    : DEFAULT_WHATSAPP_TEMPLATES[def.key];

                  const previewText = renderWhatsAppTemplate(rawVal, def.key, {
                    ...def.sampleVars,
                    clinica: formData.nombre_comercial || def.sampleVars.clinica,
                    telefono: formData.telefono || def.sampleVars.telefono,
                  });

                  const appendVariable = (token: string) => {
                    const base = rawVal;
                    const sep = base.length > 0 && !base.endsWith(' ') && !base.endsWith('\n') ? ' ' : '';
                    handleChange(def.key, `${base}${sep}${token}`);
                  };

                  const restoreDefault = () => {
                    handleChange(def.key as WhatsAppTemplateKey, DEFAULT_WHATSAPP_TEMPLATES[def.key]);
                  };

                  return (
                    <div
                      key={def.key}
                      className="bg-slate-50/75 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-black text-slate-800">{def.title}</h4>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                              {def.whereUsed}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{def.subtitle}</p>
                        </div>

                        <button
                          type="button"
                          onClick={restoreDefault}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 transition-colors shrink-0 self-start"
                        >
                          <RotateCcw size={12} />
                          <span>Restaurar predeterminado</span>
                        </button>
                      </div>

                      <textarea
                        rows={def.key === 'whatsapp_tpl_presupuesto' ? 4 : 2}
                        value={rawVal}
                        onChange={(e) => handleChange(def.key, e.target.value)}
                        placeholder={DEFAULT_WHATSAPP_TEMPLATES[def.key]}
                        className="w-full text-xs sm:text-sm p-3 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                          Variables:
                        </span>
                        {def.placeholders.map((ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() => appendVariable(ph)}
                            className="px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors"
                            title={`Insertar ${ph}`}
                          >
                            + {ph}
                          </button>
                        ))}
                      </div>

                      <div className="bg-[#e7f8ef] border border-emerald-200/80 rounded-xl p-3 space-y-1">
                        <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-700">
                          Vista previa del mensaje
                        </span>
                        <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {previewText}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: GOOGLE CALENDAR SYNC (Configuración por Administrador) */}
          {activeTab === 'calendar' && (
            <div className="space-y-6 animate-in fade-in">
              {/* Header Box */}
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div>
                  <h4 className="font-black text-sm text-slate-800">Sincronización en Vivo con Google Calendar</h4>
                  <p className="text-xs text-slate-500">
                    Permite que el equipo médico y tú sincronicen automáticamente sus citas odontológicas en Google Calendar, Apple Calendar o Microsoft Outlook.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.google_calendar_sync_enabled ?? 1)}
                    onChange={(e) => handleChange('google_calendar_sync_enabled' as any, e.target.checked ? 1 : 0)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></div>
                </label>
              </div>

              {/* Feed URL Generator Card */}
              <div className="bg-gradient-to-br from-cyan-50/70 to-teal-50/70 rounded-2xl p-5 border border-cyan-100/90 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cyan-200 text-cyan-900 uppercase">
                      Feed iCalendar (.ics) en Tiempo Real
                    </span>
                    <h5 className="font-bold text-sm text-slate-900 mt-1">Enlace de Suscripción Oficial</h5>
                    <p className="text-xs text-slate-600">
                      Cualquier cita reservada, reagendada o cancelada se actualiza en el calendario del médico.
                    </p>
                  </div>

                  {/* Doctor filter dropdown for specific feeds */}
                  <div className="flex items-center space-x-2 text-xs">
                    <span className="font-bold text-slate-700">Filtrar por Médico:</span>
                    <select
                      value={syncDoctorFilter}
                      onChange={(e) => setSyncDoctorFilter(e.target.value)}
                      className="bg-white border border-slate-300 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      <option value="all">Toda la Clínica (Todos los Médicos)</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={d.nombre}>{d.nombre}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Copy URL Input Box */}
                <div className="flex flex-wrap items-center gap-2 bg-white rounded-xl p-2.5 border border-slate-200 shadow-xs">
                  <input
                    type="text"
                    readOnly
                    value={api.getCalendarFeedUrl({
                      doctor: syncDoctorFilter === 'all' ? undefined : syncDoctorFilter,
                      token: formData.calendar_feed_token,
                    })}
                    className="flex-1 min-w-[200px] text-xs font-mono text-slate-700 bg-transparent outline-none truncate"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url = api.getCalendarFeedUrl({
                        doctor: syncDoctorFilter === 'all' ? undefined : syncDoctorFilter,
                        token: formData.calendar_feed_token,
                      });
                      navigator.clipboard.writeText(url);
                      setSyncCopied(true);
                      setTimeout(() => setSyncCopied(false), 2500);
                    }}
                    className="px-3.5 py-1.5 bg-[#00b4d8] hover:bg-[#0096c7] text-white text-xs font-black rounded-lg transition-all flex items-center space-x-1 shrink-0 active:scale-95"
                  >
                    {syncCopied ? <CheckCheck size={14} /> : <Copy size={14} />}
                    <span>{syncCopied ? '¡Copiado!' : 'Copiar URL'}</span>
                  </button>
                  <a
                    href={api.getCalendarFeedUrl({
                      doctor: syncDoctorFilter === 'all' ? undefined : syncDoctorFilter,
                      token: formData.calendar_feed_token,
                    })}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-all flex items-center space-x-1 shrink-0"
                    title="Abrir o probar feed .ics protegido en el navegador"
                  >
                    <ExternalLink size={14} />
                    <span>Probar</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleRotateCalendarToken}
                    disabled={rotatingCalendarToken}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold rounded-lg transition-all flex items-center space-x-1 shrink-0"
                    title="Revocar enlace anterior y generar nuevo token secreto"
                  >
                    <Key size={13} />
                    <span>{rotatingCalendarToken ? 'Rotando...' : 'Revocar Token'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-cyan-900/80 flex items-center space-x-1.5">
                  <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                  <span>
                    Enlace protegido con token secreto revocable (<strong>kkcal_…</strong>): nunca expone nombres de pacientes sin autorización.
                  </span>
                </p>

                {/* Instructions */}
                <div className="bg-white/80 rounded-xl p-4 border border-slate-200 text-xs text-slate-700 space-y-2">
                  <p className="font-black text-slate-900 flex items-center space-x-1.5">
                    <Sparkles size={14} className="text-cyan-600" />
                    <span>Pasos para que el administrador o médico lo agregue a su Google Calendar:</span>
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600 pl-1">
                    <li>Abre <a href="https://calendar.google.com" target="_blank" rel="noreferrer" className="text-cyan-600 font-bold underline inline-flex items-center">Google Calendar <ExternalLink size={10} className="ml-0.5 inline" /></a> en tu computadora.</li>
                    <li>En la barra izquierda, busca <strong>"Otros calendarios"</strong> y haz clic en el botón <strong>+</strong>.</li>
                    <li>Elige la opción <strong>"Desde una URL"</strong>.</li>
                    <li>Pega la URL del enlace copiado arriba y haz clic en <strong>"Añadir calendario"</strong>.</li>
                    <li>¡Listo! El calendario aparecerá en la app de Google Calendar en tu iPhone o Android sincronizado automáticamente.</li>
                  </ol>
                </div>
              </div>

              {/* Preferences: Duration & Reminder */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                    Duración Predeterminada de Cita
                  </label>
                  <select
                    value={formData.google_calendar_default_duration || 45}
                    onChange={(e) => handleChange('google_calendar_default_duration' as any, Number(e.target.value))}
                    className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-xl"
                  >
                    <option value={30}>30 Minutos (Valoración rápida)</option>
                    <option value={45}>45 Minutos (Consulta estándar recomendada)</option>
                    <option value={60}>60 Minutos (Procedimientos complejos)</option>
                    <option value={90}>90 Minutos (Cirugía o Endodoncia)</option>
                  </select>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1">
                    Recordatorio Automático en Calendario
                  </label>
                  <select
                    value={formData.google_calendar_default_reminder || 30}
                    onChange={(e) => handleChange('google_calendar_default_reminder' as any, Number(e.target.value))}
                    className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-xl"
                  >
                    <option value={15}>15 Minutos antes</option>
                    <option value={30}>30 Minutos antes (Recomendado)</option>
                    <option value={60}>1 Hora antes</option>
                    <option value={1440}>24 Horas antes (1 día)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: MÉDICOS & CONSULTORIOS (Multi-Doctor & Control de Sillones) */}
          {activeTab === 'doctores' && (
            <div className="space-y-5 animate-in fade-in">
              {/* License Status Header Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-gradient-to-r from-cyan-50 to-teal-50 rounded-2xl border border-cyan-100">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-600 text-white flex items-center justify-center font-bold shadow-xs">
                    <Stethoscope size={20} />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-black text-sm text-slate-900">Equipo Médico & Consultorios</h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cyan-200 text-cyan-900 uppercase">
                        {licenciaStatus?.addon_multi_medicos || maxAllowed > 1 ? 'Adicional Multi-Médicos Activo' : 'Licencia Base'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Médicos activos: <strong className="text-emerald-700">{activeDoctorsCount}</strong> de <strong className="text-cyan-800">{maxAllowed}</strong> permitidos ({doctors.length} registrados en total).
                    </p>
                  </div>
                </div>

                {hasReachedLimit ? (
                  <button
                    type="button"
                    onClick={onOpenLicencia}
                    className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs font-black rounded-xl shadow-xs transition-all flex items-center space-x-1.5 active:scale-95"
                  >
                    <Award size={15} />
                    <span>Ampliar Cupo en Licencia</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenNewDoctorModal}
                    className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black rounded-xl shadow-xs transition-all flex items-center space-x-1.5 active:scale-95"
                  >
                    <Plus size={15} />
                    <span>+ Dar de Alta Médico</span>
                  </button>
                )}
              </div>

              {/* License Limit Notice when reached */}
              {hasReachedLimit && (
                <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 flex items-start space-x-2.5">
                  <Award size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Límite de Médicos Activos Alcanzado ({activeDoctorsCount}/{maxAllowed}):</span>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Tu licencia actual incluye {maxAllowed} médico activo. Puedes desactivar un especialista existente o adquirir el <strong>Adicional Multi-Médicos</strong> desde Licencia & Facturación.
                    </p>
                  </div>
                </div>
              )}

              {/* Doctors Grid */}
              {loadingDoctors ? (
                <div className="p-8 text-center text-xs text-slate-400">Cargando especialistas...</div>
              ) : doctors.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-xs text-slate-500 font-semibold">No hay médicos registrados aún.</p>
                  <button
                    type="button"
                    onClick={handleOpenNewDoctorModal}
                    className="mt-2 text-xs font-bold text-cyan-700 hover:underline"
                  >
                    + Registrar primer médico
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {doctors.map((doc) => {
                    const isDocActive = doc.activo === 1;
                    return (
                      <div
                        key={doc.id}
                        className={`rounded-2xl p-4 border shadow-xs transition-all flex flex-col justify-between space-y-3 ${
                          isDocActive
                            ? 'bg-white border-slate-200 hover:border-cyan-300'
                            : 'bg-slate-50 border-rose-200 opacity-85'
                        }`}
                      >
                        <div className="flex items-start space-x-3">
                          <img
                            src={doc.foto || 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=200'}
                            alt={doc.nombre}
                            className={`w-12 h-12 rounded-xl object-cover ring-2 shrink-0 ${
                              isDocActive ? 'ring-cyan-100' : 'ring-rose-200 grayscale'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <h5 className="font-black text-sm text-slate-900 truncate">{doc.nombre}</h5>
                              <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                isDocActive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-700'
                              }`}>
                                {isDocActive ? '🟢 Activo' : '🔒 Bloqueado'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 font-medium truncate">{doc.especialidad}</p>
                            <div className="flex items-center flex-wrap gap-1.5 mt-1">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800">
                                {doc.sillon || 'Sillón 1'}
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                👥 {doc.total_pacientes ?? 0} pacientes
                              </span>
                              {doc.username && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-50 text-purple-800">
                                  🔑 @{doc.username}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <div className="flex items-center space-x-1.5 min-w-0">
                            <span className="font-semibold text-slate-700 truncate">📍 {doc.location_nombre?.replace('KoneneKoh ', '') || 'Sede Principal'}</span>
                          </div>

                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleDoctorStatus(doc)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center space-x-1 transition-all ${
                                isDocActive
                                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                              }`}
                              title={isDocActive ? 'Desactivar médico y bloquear inicio de sesión' : 'Reactivar médico y permitir acceso'}
                            >
                              {isDocActive ? <Lock size={11} /> : <Unlock size={11} />}
                              <span>{isDocActive ? 'Desactivar' : 'Activar'}</span>
                            </button>

                            {onEditDoctorMembrete && (
                              <button
                                type="button"
                                onClick={() => onEditDoctorMembrete(doc)}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200"
                                title="Personalizar membrete de sucursal de este médico"
                              >
                                Membrete
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleEditDoctor(doc)}
                              className="p-1 text-slate-400 hover:text-cyan-700 hover:bg-cyan-50 rounded-lg transition-colors"
                              title="Editar especialista"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDoctor(doc.id, doc.nombre)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Eliminar permanentemente"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 7: VISTA PREVIA MEMBRETE */}
          {activeTab === 'preview' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="bg-slate-100 p-6 rounded-2xl flex justify-center">
                {/* Paper sheet preview */}
                <div className="bg-white w-full max-w-xl rounded-xl shadow-lg border border-slate-300 p-8 space-y-6 text-slate-800">
                  
                  {/* Letterhead Header */}
                  <div className="flex items-start justify-between border-b-2 pb-4" style={{ borderColor: formData.color_primario || '#06b6d4' }}>
                    <div className="flex items-center space-x-3">
                      {hasCustomClinicLogo(formData.logotipo_url) ? (
                        <img
                          src={formData.logotipo_url}
                          alt="Logo"
                          className="h-14 w-14 object-contain rounded-lg"
                        />
                      ) : (
                        <KonenekohIsotipo
                          variant="badge"
                          primaryColor={formData.color_primario}
                          className="h-14 w-14"
                          title={formData.nombre_comercial || 'KoneneKoh'}
                        />
                      )}
                      <div>
                        <h1 className="text-base font-black tracking-tight" style={{ color: formData.color_primario || '#06b6d4' }}>
                          {formData.nombre_comercial || 'Nombre de la Clínica'}
                        </h1>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {formData.eslogan || 'Odontopediatría & Ortodoncia'}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {formData.responsable_sanitario} • {formData.cedula_profesional}
                        </p>
                      </div>
                    </div>

                    <div className="text-right text-[10px] text-slate-500 space-y-0.5">
                      <p className="font-semibold text-slate-700">{formData.telefono}</p>
                      <p>{formData.email}</p>
                      <p>{formData.sitio_web}</p>
                      {formData.registro_ssa && <p className="font-mono text-slate-400">{formData.registro_ssa}</p>}
                    </div>
                  </div>

                  {/* Body Simulation */}
                  <div className="py-4 space-y-3 opacity-60">
                    <div className="h-4 bg-slate-200 rounded w-2/5"></div>
                    <div className="h-3 bg-slate-100 rounded w-full"></div>
                    <div className="h-3 bg-slate-100 rounded w-4/5"></div>
                    <div className="h-16 bg-slate-50 border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-xs text-slate-400 italic">
                      [ Contenido del Presupuesto u Odontograma / Prescripción de Medicamentos Rx ]
                    </div>
                  </div>

                  {/* Letterhead Footer */}
                  <div className="border-t pt-3 text-[9px] text-slate-400 text-center space-y-1">
                    <p className="font-medium text-slate-500">{formData.direccion}</p>
                    <p className="italic">"{formData.nota_pie_presupuesto || formData.nota_pie_receta}"</p>
                  </div>

                </div>
              </div>
            </div>
          )}

          {/* TAB: USUARIOS Y ACCESOS (LOGIN & PERMISOS) */}
          {activeTab === 'usuarios' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-purple-50/70 border border-purple-200 p-4 rounded-2xl">
                <div className="flex items-start space-x-3">
                  <div className="p-2.5 bg-purple-600 text-white rounded-xl shrink-0">
                    <Key size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-purple-950">
                      Cuentas de Acceso, Roles y Contraseñas
                    </h4>
                    <p className="text-xs text-purple-800 mt-0.5">
                      Controla quién inicia sesión en la clínica. El perfil <strong>Recepción / Asistente</strong> accede directo a la agenda, pagos e impresión de recetas/presupuestos, sin visualizar historia clínica ni odontograma.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenNewUser}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs rounded-xl shadow-xs flex items-center space-x-1.5 transition-all shrink-0"
                >
                  <Plus size={15} />
                  <span>Nuevo Usuario</span>
                </button>
              </div>

              {loadingUsers ? (
                <div className="p-8 text-center text-xs text-slate-400">Cargando usuarios...</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {usuarios.map((u) => {
                    const isUserActive = u.activo === 1;
                    return (
                      <div
                        key={u.id}
                        className={`rounded-2xl p-4 border shadow-xs flex items-start justify-between gap-3 ${
                          isUserActive ? 'bg-white border-slate-200' : 'bg-slate-50 border-rose-200 opacity-85'
                        }`}
                      >
                        <div className="flex items-start space-x-3 min-w-0">
                          <div className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-white text-sm shrink-0 shadow-2xs ${
                            !isUserActive
                              ? 'bg-slate-400'
                              : u.rol === 'admin'
                              ? 'bg-gradient-to-tr from-[#0f4c5c] to-teal-600'
                              : u.rol === 'medico'
                              ? 'bg-gradient-to-tr from-cyan-600 to-blue-600'
                              : 'bg-gradient-to-tr from-purple-600 to-indigo-600'
                          }`}>
                            {u.rol === 'admin' ? '👑' : u.rol === 'medico' ? '🩺' : '📋'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                              <h5 className="font-black text-xs text-slate-800 truncate">{u.nombre}</h5>
                              <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                u.rol === 'admin'
                                  ? 'bg-teal-100 text-teal-800'
                                  : u.rol === 'medico'
                                  ? 'bg-cyan-100 text-cyan-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}>
                                {u.rol === 'admin' ? 'Administrador' : u.rol === 'medico' ? 'Médico' : 'Recepción / Asistente'}
                              </span>
                              <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                                isUserActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                              }`}>
                                {isUserActive ? 'Activo' : 'Bloqueado'}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-600 mt-0.5">
                              Usuario: <strong className="text-slate-900">{u.username}</strong>
                            </p>
                            {u.doctor_nombre && (
                              <p className="text-[10px] text-cyan-800 font-semibold">
                                🩺 Vinculado a: {u.doctor_nombre}
                              </p>
                            )}
                            {u.email && <p className="text-[10px] text-slate-400 truncate">{u.email}</p>}

                            <p className="text-[10px] text-slate-500 mt-1.5 leading-snug">
                              {u.rol === 'recepcion'
                                ? '🔒 Solo Agenda, Cobranza, Estados de Cuenta, Recetas (Imprimir) y Presupuestos (PDF/Enviar).'
                                : '🔓 Acceso clínico completo: Odontogramas, Historial Médico, Recetas y Consultas.'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col space-y-1 shrink-0 items-end">
                          <div className="flex items-center space-x-1">
                            <button
                              type="button"
                              onClick={() => handleEditUser(u)}
                              className="p-1.5 text-slate-400 hover:text-cyan-700 hover:bg-cyan-50 rounded-lg transition-colors"
                              title="Editar usuario, rol o cambiar contraseña"
                            >
                              <Edit2 size={14} />
                            </button>
                            {!(u.rol === 'admin' && usuarios.filter((usr) => usr.rol === 'admin' && usr.activo === 1).length <= 1) && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                title="Eliminar usuario"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                          {!(u.rol === 'admin' && isUserActive && usuarios.filter((usr) => usr.rol === 'admin' && usr.activo === 1).length <= 1) && (
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center space-x-1 transition-all ${
                                isUserActive
                                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                              }`}
                              title={isUserActive ? 'Desactivar y bloquear inicio de sesión' : 'Reactivar acceso'}
                            >
                              {isUserActive ? <Lock size={11} /> : <Unlock size={11} />}
                              <span>{isUserActive ? 'Bloquear' : 'Activar'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <div>
              {savedSuccess && (
                <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                  <Check size={14} className="mr-1.5" /> Cambios de personalización guardados exitosamente
                </span>
              )}
            </div>

            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Cerrar
              </button>
              
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 text-xs font-black text-white bg-cyan-600 hover:bg-cyan-700 active:scale-95 rounded-xl shadow-md transition-all flex items-center space-x-2"
              >
                <Check size={16} />
                <span>{saving ? 'Guardando...' : 'Guardar y Aplicar Membrete'}</span>
              </button>
            </div>
          </div>

        </form>

      </div>

      {/* SUB-MODAL: ALTA / EDICIÓN DE MÉDICO */}
      {showDoctorModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in zoom-in-95 duration-150">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-gradient-to-r from-cyan-600 to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Stethoscope size={20} />
                <h3 className="font-black text-sm">
                  {editingDoctorId ? 'Editar Especialista Médico' : 'Dar de Alta Nuevo Médico'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDoctorModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDoctor} className="p-6 space-y-4 overflow-y-auto flex-1">
              {doctorError && (
                <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-semibold">
                  {doctorError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nombre Completo del Doctor(a) *
                </label>
                <input
                  type="text"
                  required
                  value={docNombre}
                  onChange={(e) => setDocNombre(e.target.value)}
                  placeholder="Ej. Dr. Fernando Silva Méndez"
                  className="w-full text-xs font-semibold px-3.5 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Especialidad *
                  </label>
                  <input
                    type="text"
                    required
                    value={docEspecialidad}
                    onChange={(e) => setDocEspecialidad(e.target.value)}
                    placeholder="Ej. Endodoncia Microscópica"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cédula Profesional / SSA
                  </label>
                  <input
                    type="text"
                    value={docCedula}
                    onChange={(e) => setDocCedula(e.target.value)}
                    placeholder="Ej. CED. 9481234 / ESP. 30219"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Sede Clínica Asignada
                  </label>
                  <select
                    value={docLocationId}
                    onChange={(e) => setDocLocationId(Number(e.target.value))}
                    className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.nombre.replace('KoneneKoh ', '')} ({loc.codigo})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Consultorio / Sillón Asignado *
                  </label>
                  <input
                    type="text"
                    required
                    value={docSillon}
                    onChange={(e) => setDocSillon(e.target.value)}
                    placeholder="Ej. Sillón 1 (Pediatría), Quirófano..."
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    type="text"
                    value={docTelefono}
                    onChange={(e) => setDocTelefono(e.target.value)}
                    placeholder="55 1234 5678"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    WhatsApp para Confirmaciones
                  </label>
                  <input
                    type="text"
                    value={docWhatsapp}
                    onChange={(e) => setDocWhatsapp(e.target.value)}
                    placeholder="5215512345678"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tarifa Base de Consulta
                  </label>
                  <input
                    type="text"
                    value={docTarifa}
                    onChange={(e) => setDocTarifa(e.target.value)}
                    placeholder="Ej. $700 - $1,500"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Horario Habitual
                  </label>
                  <input
                    type="text"
                    value={docHorario}
                    onChange={(e) => setDocHorario(e.target.value)}
                    placeholder="Lunes a Viernes · 09:00 - 18:00"
                    className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  URL de Foto o Avatar
                </label>
                <input
                  type="text"
                  value={docFoto}
                  onChange={(e) => setDocFoto(e.target.value)}
                  placeholder="https://..."
                  className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              {/* Access / Login Credentials & Status */}
              {!editingDoctorId ? (
                <div className="bg-purple-50/70 p-3.5 rounded-2xl border border-purple-200 space-y-2.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-900 flex items-center space-x-1.5">
                    <Key size={12} />
                    <span>Cuenta de Inicio de Sesión para el Médico (Opcional)</span>
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Usuario Login</label>
                      <input
                        type="text"
                        value={docUsername}
                        onChange={(e) => setDocUsername(e.target.value)}
                        placeholder="ej. dr.silva"
                        className="w-full text-xs font-mono bg-white px-3 py-1.5 border border-purple-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Contraseña Inicial</label>
                      <input
                        type="text"
                        value={docPassword}
                        onChange={(e) => setDocPassword(e.target.value)}
                        placeholder="1234"
                        className="w-full text-xs font-mono bg-white px-3 py-1.5 border border-purple-200 rounded-xl"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Estatus del Médico y Acceso</span>
                    <span className="text-[11px] text-slate-500">
                      Si está desactivado, se bloquea su inicio de sesión.
                    </span>
                  </div>
                  <select
                    value={docActivo}
                    onChange={(e) => setDocActivo(Number(e.target.value))}
                    className={`text-xs font-black px-3 py-1.5 rounded-xl border ${
                      docActivo === 1
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                    }`}
                  >
                    <option value={1}>🟢 Activo (Acceso Permitido)</option>
                    <option value={0}>🔒 Desactivado (Bloqueado)</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDoctorModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="px-5 py-2 text-xs font-black bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl shadow-xs transition-all active:scale-95"
                >
                  {savingDoc ? 'Guardando...' : editingDoctorId ? 'Actualizar Médico' : 'Guardar y Dar de Alta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUB-MODAL: ALTA / EDICIÓN DE USUARIO DEL SISTEMA */}
      {showUserModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in zoom-in-95 duration-150">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-gradient-to-r from-purple-600 to-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Key size={20} />
                <h3 className="font-black text-sm">
                  {editingUserId ? 'Editar Usuario & Contraseña' : 'Crear Nuevo Usuario de Acceso'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4">
              {userError && (
                <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-semibold">
                  {userError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nombre Completo *
                </label>
                <input
                  type="text"
                  required
                  value={userNombre}
                  onChange={(e) => setUserNombre(e.target.value)}
                  placeholder="Ej. Ana Laura Pérez (Recepción)"
                  className="w-full text-xs font-semibold px-3.5 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Usuario (Login) *
                  </label>
                  <input
                    type="text"
                    required
                    value={userUsername}
                    onChange={(e) => setUserUsername(e.target.value)}
                    placeholder="ej. recepcion2"
                    className="w-full text-xs font-mono font-bold px-3.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Rol / Permisos *
                  </label>
                  <select
                    value={userRol}
                    onChange={(e) => setUserRol(e.target.value as UserRole)}
                    className="w-full text-xs font-bold px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="recepcion">📋 Recepción / Asistente</option>
                    <option value="medico">🩺 Médico Tratante</option>
                    <option value="admin">👑 Administrador General</option>
                  </select>
                </div>
              </div>

              {userRol === 'medico' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Vincular con Perfil de Médico
                  </label>
                  <select
                    value={userDoctorId}
                    onChange={(e) => setUserDoctorId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full text-xs font-semibold px-3 py-2 border border-cyan-300 rounded-xl bg-cyan-50/40"
                  >
                    <option value="">-- Seleccionar Médico --</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nombre} ({d.location_nombre?.replace('KoneneKoh ', '') || 'Sede'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Sucursal Asignada
                </label>
                <select
                  value={userLocationId}
                  onChange={(e) => setUserLocationId(Number(e.target.value))}
                  className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.nombre} ({loc.codigo})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Correo Electrónico
                </label>
                <input
                  type="email"
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="usuario@clinica.com"
                  className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {editingUserId ? 'Nueva Contraseña (Dejar en blanco para mantener actual)' : 'Contraseña de Acceso *'}
                </label>
                <input
                  type="password"
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder={editingUserId ? '••••••••' : 'Asigna una contraseña'}
                  className="w-full text-xs px-3.5 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 text-xs font-black bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-xs transition-all active:scale-95"
                >
                  {savingUser ? 'Guardando...' : editingUserId ? 'Actualizar Cuenta' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};