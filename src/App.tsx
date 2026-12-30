import React, { lazy, Suspense, useState, useEffect } from 'react';
import { Patient, Tratamiento, Location, ClinicaConfig, LicenciaStatus, UserAccount, Doctor } from './types';
import { api, getAuthToken, isDemoHost, isLocalDemo, resolveProtectedMediaUrl } from './services/api';
import { getPatientAvatarUrl } from './utils/patientAvatar';
import { GeneralesModule } from './components/Pacientes/GeneralesModule';
import { PresupuestosModule } from './components/Presupuestos/PresupuestosModule';
import { PagosModule } from './components/Pagos/PagosModule';
import { DashboardModule } from './components/Dashboard/DashboardModule';
import { ErrorBoundary } from './components/UI/ErrorBoundary';
import { useFeedback } from './components/UI/FeedbackProvider';
import { ReadOnlyBanner } from './components/Licencia/ReadOnlyBanner';
import { LoginScreen } from './components/Auth/LoginScreen';
import { PatientQuickSearchModal } from './components/UI/PatientQuickSearchModal';
import { KonenekohIsotipo, hasCustomClinicLogo } from './components/UI/KonenekohIsotipo';

function lazyNamed<K extends string, T extends Record<K, React.ComponentType<any>>>(
  loader: () => Promise<T>,
  key: K
) {
  return lazy(async () => ({ default: (await loader())[key] }));
}

const AntecedentesModule = lazyNamed(() => import('./components/Antecedentes/AntecedentesModule'), 'AntecedentesModule');
const InventarioModule = lazyNamed(() => import('./components/Productos/InventarioModule'), 'InventarioModule');
const TratamientosModule = lazyNamed(() => import('./components/Tratamientos/TratamientosModule'), 'TratamientosModule');
const ConsultasModule = lazyNamed(() => import('./components/Consultas/ConsultasModule'), 'ConsultasModule');
const RecetasModule = lazyNamed(() => import('./components/Recetas/RecetasModule'), 'RecetasModule');
const NotasModule = lazyNamed(() => import('./components/Notas/NotasModule'), 'NotasModule');
const DiagnosticosModule = lazyNamed(() => import('./components/Diagnosticos/DiagnosticosModule'), 'DiagnosticosModule');
const ConfiguracionClinicaModal = lazyNamed(() => import('./components/Administracion/ConfiguracionClinicaModal'), 'ConfiguracionClinicaModal');
const DoctorMembreteModal = lazyNamed(() => import('./components/Administracion/DoctorMembreteModal'), 'DoctorMembreteModal');
const SucursalesAdminModal = lazyNamed(() => import('./components/Administracion/SucursalesAdminModal'), 'SucursalesAdminModal');
const ComplianceAuditModal = lazyNamed(() => import('./components/Administracion/ComplianceAuditModal'), 'ComplianceAuditModal');
const LicenciaAdminModal = lazyNamed(() => import('./components/Licencia/LicenciaAdminModal'), 'LicenciaAdminModal');
const OnboardingTourModal = lazyNamed(() => import('./components/Onboarding/OnboardingTourModal'), 'OnboardingTourModal');
const InitialSetupWizardModal = lazyNamed(() => import('./components/Onboarding/InitialSetupWizardModal'), 'InitialSetupWizardModal');

const ModuleLoadingFallback: React.FC = () => (
  <div className="bg-white rounded-3xl border border-slate-200 p-8 animate-pulse space-y-4">
    <div className="h-5 w-48 bg-slate-200 rounded-lg" />
    <div className="h-32 bg-slate-100 rounded-2xl" />
  </div>
);
import { buildEffectiveLetterhead } from './utils/letterhead';
import { renderWhatsAppTemplate, buildWhatsAppUrl } from './utils/whatsappTemplates';
import {
  Search, Plus, UserPlus, Users, User, Calendar, Clipboard, ClipboardList,
  Wallet, Banknote, MessageSquare, ShoppingBag, Info, Award, Crown, Baby, MapPin,
  Package, Stethoscope, LogOut, Check, Trash2, X, Menu, PanelLeftClose, PanelLeftOpen, PanelRightOpen,
  ChevronLeft, ChevronDown, Sparkles, Phone, ShieldCheck, Building2, LayoutDashboard, Globe,
  Settings, Pill, Store, Lock, Key, CreditCard, ShieldAlert, Mail, HelpCircle
} from 'lucide-react';

export function App() {
  const { toast, confirm } = useFeedback();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [activeLocationFilter, setActiveLocationFilter] = useState<number | 'all'>('all');
  const [doctorFilterPatientList, setDoctorFilterPatientList] = useState<number | 'all'>('all');
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [tratamientos, setTratamientos] = useState<Tratamiento[]>([]);
  const [userMenuOpen, setUserMenuOpen] = useState<boolean>(false);
  const [patientFilterType, setPatientFilterType] = useState<'all' | 'minors' | 'adults'>('all');
  const [licenciaStatus, setLicenciaStatus] = useState<LicenciaStatus>({
    hasLicense: true,
    valid: true,
    expired: false,
    isReadOnly: false,
    daysRemaining: 365,
    tipo: 'ANUAL',
    titular: 'KoneneKoh SmileMaker',
    codigo: 'KK-2026-PRO',
    auto_renovacion: 1
  });
  const [clinicaConfig, setClinicaConfig] = useState<ClinicaConfig>({
    nombre_comercial: 'KoneneKoh SmileMaker',
    eslogan: 'Dental Suite · Gestión Odontológica',
    logotipo_url: '',
    direccion: 'Av. Candiles 512, Col. Candiles, Corregidora, Qro. C.P. 76903',
    telefono: '55 6969 3576',
    whatsapp: '55 6969 3576',
    email: 'coldway@hotmail.com',
    responsable_sanitario: 'Dra. Rebeca Aguilar Ramos',
    cedula_profesional: 'Céd. Prof. 8472910 UNAM',
    color_primario: '#0D9488',
  });

  // Authentication & Role Session State
  const [authenticatedUser, setAuthenticatedUser] = useState<UserAccount | null>(() => {
    try {
      const token = getAuthToken();
      const saved = localStorage.getItem('konenekoh_session_user');
      if (!token || !saved) {
        localStorage.removeItem('konenekoh_session_user');
        return null;
      }
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });

  const currentUser: UserAccount = authenticatedUser || {
    id: 1,
    username: 'raguilar',
    nombre: 'Dr. Roberto Aguilar',
    email: 'raguilar@konenekoh.com',
    rol: 'admin',
    activo: 1,
    avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200',
  };

  const isAssistant = currentUser.rol === 'recepcion';
  const loggedDoctor = doctors.find(d => d.id === currentUser.doctor_id)
    || doctors.find(d => d.nombre.toLowerCase() === currentUser.nombre.toLowerCase())
    || null;

  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Active navigation section (Restores 'consultas' if receptionist, 'dashboard' if admin)
  const [activeSection, setActiveSection] = useState<
    'dashboard' | 'generales' | 'diagnosticos' | 'consultas' | 'antecedentes' | 'presupuestos' | 'recetas' | 'pagos' | 'notas' | 'compras'
  >(() => {
    try {
      const saved = localStorage.getItem('konenekoh_session_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (u.rol === 'recepcion') return 'consultas';
      }
    } catch {}
    return 'dashboard';
  });

  // Mobile navigation & desktop ergonomics state
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [showQuickSearch, setShowQuickSearch] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('konenekoh_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [patientListHidden, setPatientListHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('konenekoh_patient_list_hidden') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('konenekoh_sidebar_collapsed', String(sidebarCollapsed));
    } catch {}
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('konenekoh_patient_list_hidden', String(patientListHidden));
    } catch {}
  }, [patientListHidden]);

  // Global Ctrl+K / Cmd+K shortcut for quick patient switcher
  useEffect(() => {
    if (!authenticatedUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticatedUser]);

  // Sync dynamic brand tokens from clinic primary color
  useEffect(() => {
    const rawColor = clinicaConfig.color_primario || '#0D9488';
    const primary = /^#[0-9a-f]{3,8}$/i.test(rawColor) ? rawColor : '#0D9488';
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--brand-primary', primary);
    rootStyle.setProperty('--brand-primary-dark', `color-mix(in srgb, ${primary} 50%, #0F3D4C)`);
    rootStyle.setProperty('--brand-primary-soft', `color-mix(in srgb, ${primary} 12%, #ffffff)`);
    rootStyle.setProperty('--brand-primary-ring', `color-mix(in srgb, ${primary} 30%, transparent)`);
  }, [clinicaConfig.color_primario]);

  // Modals
  const [showInventarioModal, setShowInventarioModal] = useState<boolean>(false);
  const [showTratamientosModal, setShowTratamientosModal] = useState<boolean>(false);
  const [showInfoModal, setShowInfoModal] = useState<boolean>(false);
  const [showInitialSetupModal, setShowInitialSetupModal] = useState<boolean>(false);
  const [showTourModal, setShowTourModal] = useState<boolean>(false);
  const [showNewPatientModal, setShowNewPatientModal] = useState<boolean>(false);

  useEffect(() => {
    if (!authenticatedUser) return;
    try {
      const setupDone = localStorage.getItem('konenekoh_initial_setup_done') === 'true';
      if (authenticatedUser.rol === 'admin' && !isDemoHost && !setupDone) {
        setShowInitialSetupModal(true);
        return;
      }
      const seenKey = `konenekoh_tour_seen_${authenticatedUser.username}`;
      if (!localStorage.getItem(seenKey)) {
        setShowTourModal(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [authenticatedUser?.username, authenticatedUser?.rol]);
  const [showParentsModal, setShowParentsModal] = useState<boolean>(false);
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [showMembreteModal, setShowMembreteModal] = useState<boolean>(false);
  const [membreteTargetDoctor, setMembreteTargetDoctor] = useState<Doctor | null>(null);
  const [showSucursalesModal, setShowSucursalesModal] = useState<boolean>(false);
  const [showLicenciaModal, setShowLicenciaModal] = useState<boolean>(false);
  const [showComplianceModal, setShowComplianceModal] = useState<boolean>(false);

  // New patient form
  const [newNombre, setNewNombre] = useState<string>('');
  const [newFechaNac, setNewFechaNac] = useState<string>('');
  const [newGenero, setNewGenero] = useState<'Femenino' | 'Masculino' | ''>('');
  const [newTelefono, setNewTelefono] = useState<string>('');
  const [newTutor, setNewTutor] = useState<string>('');
  const [newLocationId, setNewLocationId] = useState<number>(1);
  const [newDoctorId, setNewDoctorId] = useState<number>(1);

  useEffect(() => {
    const handleAuthExpired = () => {
      setAuthenticatedUser(null);
      setUserMenuOpen(false);
    };
    window.addEventListener('konenekoh:auth-expired', handleAuthExpired);
    return () => window.removeEventListener('konenekoh:auth-expired', handleAuthExpired);
  }, []);

  useEffect(() => {
    if (authenticatedUser) {
      api.verifySession().then((verifiedUser) => {
        if (!verifiedUser) {
          setAuthenticatedUser(null);
          return;
        }
        setAuthenticatedUser(verifiedUser);
      });
      loadInitialData();
    } else {
      api.getClinicaConfig().then((cfg) => {
        if (cfg) setClinicaConfig(cfg);
      }).catch(() => {});
      setLoading(false);
    }
  }, [authenticatedUser?.id]);

  const loadInitialData = async (locFilter: number | 'all' = activeLocationFilter) => {
    try {
      setLoading(true);
      const [patientsData, tratData, locationsData, doctorsData, configData, licData] = await Promise.all([
        api.getPatients(undefined, locFilter !== 'all' ? locFilter : undefined),
        api.getTratamientos(),
        api.getLocations(),
        api.getDoctors().catch(() => []),
        api.getClinicaConfig().catch(() => null),
        api.getLicenciaStatus().catch(() => null),
      ]);
      setPatients(patientsData);
      setTratamientos(tratData);
      setLocations(locationsData);
      setDoctors(doctorsData);
      if (configData) {
        setClinicaConfig(configData);
      }
      if (licData) {
        setLicenciaStatus(licData);
      }
      if (locationsData.length > 0 && !newLocationId) {
        setNewLocationId(locationsData[0].id);
      }
      if (patientsData.length > 0 && (!selectedPatientId || !patientsData.some(p => p.id === selectedPatientId))) {
        setSelectedPatientId(patientsData[0].id);
      }
    } catch (err) {
      console.error('Error al inicializar datos:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLocationChange = async (newLoc: number | 'all') => {
    setActiveLocationFilter(newLoc);
    try {
      setLoading(true);
      const filtered = await api.getPatients(searchQuery || undefined, newLoc !== 'all' ? newLoc : undefined);
      setPatients(filtered);
      if (filtered.length > 0 && (!selectedPatientId || !filtered.some(p => p.id === selectedPatientId))) {
        setSelectedPatientId(filtered[0].id);
      }
    } catch (err) {
      console.error('Error al filtrar pacientes por ubicación:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (term: string) => {
    setSearchQuery(term);
    try {
      const filtered = await api.getPatients(term, activeLocationFilter !== 'all' ? activeLocationFilter : undefined);
      setPatients(filtered);
      if (filtered.length > 0 && (!selectedPatientId || !filtered.some(p => p.id === selectedPatientId))) {
        setSelectedPatientId(filtered[0].id);
      }
    } catch (err) {
      console.error('Error buscando pacientes:', err);
    }
  };

  const isMinorPatient = (birthDateStr?: string): boolean => {
    if (!birthDateStr) return false;
    const birth = new Date(birthDateStr);
    const today = new Date();
    let a = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) a--;
    return a < 18;
  };

  const calculatePatientAge = (birthDateStr?: string): number => {
    if (!birthDateStr) return 0;
    const birth = new Date(birthDateStr);
    const today = new Date();
    let a = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) a--;
    return a > 0 ? a : 0;
  };

  const displayedPatients = patients.filter((p) => {
    if (patientFilterType === 'minors' && !isMinorPatient(p.fecha_nacimiento)) return false;
    if (patientFilterType === 'adults' && isMinorPatient(p.fecha_nacimiento)) return false;
    if (doctorFilterPatientList !== 'all' && p.doctor_id !== doctorFilterPatientList) return false;
    return true;
  });

  const handleCreatePatient = async () => {
    if (licenciaStatus.isReadOnly) {
      toast.warning('Tu licencia ha expirado o el sistema se encuentra en Modo Consulta (Solo Lectura). Puedes revisar y exportar expedientes, pero para registrar nuevos pacientes se requiere renovar tu suscripción.');
      setShowLicenciaModal(true);
      return;
    }
    if (!newNombre) {
      toast.warning('Ingresa el nombre del paciente');
      return;
    }
    try {
      const created = await api.createPatient({
        nombre: newNombre,
        fecha_nacimiento: newFechaNac,
        genero: newGenero,
        telefono: newTelefono,
        celular: newTelefono,
        padre_tutor: newTutor,
        location_id: newLocationId,
        doctor_id: newDoctorId,
        activo: 1,
      });
      setShowNewPatientModal(false);
      setNewNombre('');
      setNewFechaNac('');
      setNewGenero('');
      setNewTelefono('');
      setNewTutor('');
      await loadInitialData();
      setSelectedPatientId(created.id);
      setMobileView('detail');
    } catch (err) {
      console.error('Error al crear paciente:', err);
    }
  };

  const handleDeletePatient = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: 'Eliminar paciente',
      message: '¿Deseas eliminar este paciente y todos sus expedientes clínicos?',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deletePatient(id);
      const updated = patients.filter(p => p.id !== id);
      setPatients(updated);
      if (selectedPatientId === id && updated.length > 0) {
        setSelectedPatientId(updated[0].id);
      }
    } catch (err) {
      console.error('Error al eliminar paciente:', err);
    }
  };

  const handleSaveClinicaConfig = async (newConfig: ClinicaConfig) => {
    const updated = await api.updateClinicaConfig(newConfig);
    setClinicaConfig(updated);
  };

  const handleLocationsUpdated = async () => {
    await loadInitialData(activeLocationFilter);
  };

  const handleLoginSuccess = (user: UserAccount) => {
    setAuthenticatedUser(user);
    try {
      localStorage.setItem('konenekoh_session_user', JSON.stringify(user));
    } catch (e) {
      console.error(e);
    }
    if (user.doctor_id) setNewDoctorId(user.doctor_id);
    if (user.location_id) setNewLocationId(user.location_id);

    // Receptionist lands on Appointments/Schedule, Doctor/Admin lands on Dashboard
    if (user.rol === 'recepcion') {
      setActiveSection('consultas');
    } else {
      setActiveSection('dashboard');
    }
  };

  const handleLogout = () => {
    api.logout();
    setAuthenticatedUser(null);
    setUserMenuOpen(false);
  };

  // If user is not authenticated, render LoginScreen
  if (!authenticatedUser) {
    return (
      <LoginScreen
        clinicaConfig={clinicaConfig}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  const selectedPatient = patients.find((p) => p.id === selectedPatientId);
  const assignedDoctorForPatient = selectedPatient
    ? (doctors.find(d => d.id === selectedPatient.doctor_id) || loggedDoctor)
    : loggedDoctor;
  const assignedLocationForDoc = locations.find(
    l => l.id === (assignedDoctorForPatient?.location_id || selectedPatient?.location_id || currentUser.location_id)
  );
  const effectivePatientConfig = buildEffectiveLetterhead(
    clinicaConfig,
    assignedDoctorForPatient,
    assignedLocationForDoc
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#eef7f9] text-slate-800">
      {/* 0. READ-ONLY ALERT BANNER (If License is Expired) */}
      <ReadOnlyBanner
        status={licenciaStatus}
        onOpenLicenseModal={() => setShowLicenciaModal(true)}
        onExportData={async () => {
          await api.exportFullData();
        }}
      />

      {isDemoHost && (
        <div className={`text-[11px] font-bold px-4 py-1.5 flex items-center justify-center space-x-2 border-b ${
          isLocalDemo
            ? 'bg-emerald-950 text-emerald-100 border-emerald-800/60'
            : 'bg-slate-900 text-cyan-100 border-cyan-800/60'
        }`}>
          <Lock size={13} className={isLocalDemo ? 'text-emerald-400 shrink-0' : 'text-cyan-400 shrink-0'} />
          <span>
            {isLocalDemo
              ? 'Demo Local Editable (Guardado en navegador) — Puedes crear, editar y capturar pantallas libremente.'
              : 'Modo Demostración Pública (Solo Lectura) — Puedes explorar los módulos y roles; las modificaciones y descargas están deshabilitadas.'}
          </span>
        </div>
      )}

      {/* 1. TOP HEADER (Responsive, Clean & Uncluttered) */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[#D9E8EC] shadow-2xs px-2.5 sm:px-5 py-2.5 flex items-center justify-between gap-1.5 sm:gap-3 sticky top-0 z-40">
        {/* Left: Mobile menu button & Brand (With guaranteed responsive truncation) */}
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-1.5 text-slate-600 hover:text-[#0F3D4C] rounded-xl hover:bg-[#F0FDFA] shrink-0"
            title="Abrir menú"
            aria-label="Abrir menú de navegación"
          >
            <Menu size={22} />
          </button>

          <div
            className="flex items-center space-x-2 sm:space-x-2.5 cursor-pointer group min-w-0"
            onClick={() => setActiveSection(isAssistant ? 'consultas' : 'dashboard')}
            title={isAssistant ? 'Ir a la Agenda y Recepción' : 'Ir al Dashboard Principal'}
          >
            {hasCustomClinicLogo(clinicaConfig.logotipo_url) ? (
              <img
                src={clinicaConfig.logotipo_url}
                alt={clinicaConfig.nombre_comercial}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl object-contain bg-white p-1 border border-[#D9E8EC] shadow-2xs group-hover:scale-105 transition-transform shrink-0"
              />
            ) : (
              <KonenekohIsotipo
                variant="badge"
                primaryColor={clinicaConfig.color_primario}
                className="w-9 h-9 sm:w-10 sm:h-10 shadow-2xs group-hover:scale-105 transition-transform shrink-0"
                title={clinicaConfig.nombre_comercial || 'KoneneKoh SmileMaker Dental Suite'}
              />
            )}
            <div className="min-w-0 max-w-[138px] sm:max-w-[230px] md:max-w-[280px]">
              {(!clinicaConfig.nombre_comercial || /^konenekoh/i.test(clinicaConfig.nombre_comercial)) ? (
                <>
                  <h1 className="text-sm sm:text-base md:text-lg font-black tracking-tight leading-tight truncate">
                    <span className="text-[#0F3D4C]">Konene</span>
                    <span className="text-[#0D9488]">Koh</span>
                  </h1>
                  <p className="text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase text-[#0D9488] truncate">
                    SmileMaker <span className="hidden sm:inline">· Dental Suite</span>
                  </p>
                </>
              ) : (
                <>
                  <h1 className="text-sm sm:text-base md:text-lg font-black tracking-tight text-[#0F3D4C] leading-tight truncate">
                    {clinicaConfig.nombre_comercial}
                  </h1>
                  <p
                    className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase truncate"
                    style={{ color: 'var(--brand-primary-dark)' }}
                  >
                    {clinicaConfig.eslogan || 'KoneneKoh SmileMaker Dental Suite'}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center-Left: Location Selector Pill */}
        <div className="hidden sm:flex items-center space-x-1.5 bg-slate-100/90 hover:bg-slate-200/80 border border-slate-200/90 rounded-2xl px-2.5 py-1.5 shadow-2xs transition-colors shrink-0 max-w-[140px] md:max-w-[190px]">
          <Building2 size={15} className="text-purple-600 shrink-0" />
          <select
            value={activeLocationFilter}
            onChange={(e) => {
              const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
              handleLocationChange(val);
            }}
            className="bg-transparent text-xs font-bold text-slate-700 cursor-pointer focus:outline-none pr-1 truncate w-full"
            title="Seleccionar Sede o Red Completa"
            aria-label="Seleccionar sucursal"
          >
            <option value="all">Red Completa ({locations.length} Sedes)</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.nombre.replace('KoneneKoh ', '')}
              </option>
            ))}
          </select>
        </div>

        {/* Center: Global Search Bar + Ctrl+K Quick Palette Trigger */}
        <div className="hidden sm:block flex-1 min-w-[140px] max-w-md mx-2">
          <div className="relative flex items-center">
            <Search className="absolute left-3 text-[#0D9488] pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Buscar paciente por nombre o folio..."
              aria-label="Filtrar lista de pacientes"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className="w-full pl-9 pr-16 py-1.5 bg-[#F4F9FA] hover:bg-white focus:bg-white border border-[#D9E8EC] focus:border-[#0D9488] rounded-full text-xs text-slate-800 focus:outline-none transition-all shadow-2xs truncate"
            />
            <button
              type="button"
              onClick={() => setShowQuickSearch(true)}
              aria-label="Abrir buscador rápido de pacientes (Ctrl+K)"
              title="Buscador rápido de pacientes (Ctrl+K / Cmd+K)"
              className="inline-flex items-center gap-1 absolute right-1.5 px-2 py-0.5 text-[11px] font-bold text-slate-500 hover:text-[#0F3D4C] bg-white border border-slate-200 rounded-full shadow-2xs transition-colors"
            >
              <span>Ctrl+K</span>
            </button>
          </div>
        </div>

        {/* Right: Primary Action [+ Paciente] & User Profile Avatar Dropdown */}
        <div className="flex items-center space-x-1 sm:space-x-2.5 shrink-0 relative">
          <button
            type="button"
            onClick={() => setShowQuickSearch(true)}
            aria-label="Buscar paciente"
            title="Buscar paciente"
            className="sm:hidden p-2 rounded-xl border border-[#D9E8EC] bg-[#F4F9FA] hover:bg-white text-[#0F3D4C] shrink-0"
          >
            <Search size={15} />
          </button>
          {/* Read-Only mode alert badge (if expired) */}
          {licenciaStatus.isReadOnly && (
            <button
              type="button"
              onClick={() => setShowLicenciaModal(true)}
              className="px-2 py-1 bg-rose-50 text-rose-700 border border-rose-300 rounded-xl text-xs font-black flex items-center space-x-1 animate-pulse shrink-0"
              title="Modo Consulta Activo. Haz clic para renovar licencia."
            >
              <Lock size={12} className="text-rose-600 shrink-0" />
              <span className="hidden sm:inline">Modo Consulta</span>
            </button>
          )}

          {/* Guide / Interactive Tour Button (Always accessible as reference) */}
          <button
            type="button"
            onClick={() => setShowTourModal(true)}
            className="px-2.5 sm:px-3 py-2 text-xs font-bold rounded-xl border border-[#99F6E4] bg-[#F0FDFA] hover:bg-[#CCFBF1] text-[#0F3D4C] transition-all flex items-center space-x-1.5 shrink-0"
            title="Abrir Tour Guiado y Referencia Rápida"
          >
            <HelpCircle size={15} className="text-[#0D9488] shrink-0" />
            <span className="hidden sm:inline">Guía</span>
          </button>

          {/* Primary Quick Action Button: [+ Paciente] */}
          <button
            type="button"
            onClick={() => {
              if (licenciaStatus.isReadOnly) {
                setShowLicenciaModal(true);
              } else {
                setShowNewPatientModal(true);
              }
            }}
            className={`px-3 sm:px-4 py-2 text-xs font-black rounded-xl shadow-xs transition-all flex items-center space-x-1.5 active:scale-95 shrink-0 ${
              licenciaStatus.isReadOnly
                ? 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                : 'text-white shadow-cyan-900/10 hover:brightness-95'
            }`}
            style={
              licenciaStatus.isReadOnly
                ? undefined
                : { backgroundColor: 'var(--brand-primary-dark)' }
            }
            title={licenciaStatus.isReadOnly ? 'Requiere licencia activa para crear pacientes' : 'Registrar nuevo paciente'}
          >
            {licenciaStatus.isReadOnly ? <Lock size={14} className="text-amber-600" /> : <UserPlus size={15} />}
            <span className="hidden sm:inline">+ Paciente</span>
            <span className="sm:hidden">+</span>
          </button>

          {/* User Profile Avatar with Floating Dropdown */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center space-x-2 p-1 sm:px-2 sm:py-1.5 rounded-xl hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-all text-left shrink-0"
              title="Perfil de Usuario, Roles y Configuración"
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-black text-xs shadow-2xs shrink-0 ${
                currentUser.rol === 'admin' 
                  ? 'bg-gradient-to-tr from-[#0F3D4C] to-[#0D9488]' 
                  : currentUser.rol === 'medico'
                  ? 'bg-gradient-to-tr from-[#0D9488] to-[#14B8A6]'
                  : 'bg-gradient-to-tr from-purple-600 to-indigo-600'
              }`}>
                {currentUser.rol === 'admin' ? 'AD' : currentUser.rol === 'medico' ? 'MD' : 'RC'}
              </div>
              <div className="hidden xl:block text-left">
                <span className="block text-xs font-bold text-slate-800 leading-tight">
                  {currentUser.nombre.split(' ')[0]} {currentUser.nombre.split(' ')[1] || ''}
                </span>
                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  currentUser.rol === 'admin' ? 'text-teal-600' : currentUser.rol === 'medico' ? 'text-cyan-700' : 'text-purple-600'
                }`}>
                  {currentUser.rol === 'admin' ? (
                    <><Crown size={11} /> Administrador</>
                  ) : currentUser.rol === 'medico' ? (
                    <><Stethoscope size={11} /> Médico Especialista</>
                  ) : (
                    <><ClipboardList size={11} /> Recepción & Asistente</>
                  )}
                </span>
              </div>
              <ChevronDown size={14} className="text-slate-400 hidden sm:block shrink-0" />
            </button>

            {/* Floating Dropdown Menu */}
            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-40 animate-in fade-in slide-in-from-top-2 text-xs">
                  {/* User info header */}
                  <div className="px-4 py-2.5 border-b border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-slate-800 truncate">{currentUser.nombre}</p>
                      <span className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                        currentUser.rol === 'admin' 
                          ? 'bg-teal-100 text-teal-800' 
                          : currentUser.rol === 'medico'
                          ? 'bg-cyan-100 text-cyan-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}>
                        {currentUser.rol === 'admin' ? 'Admin' : currentUser.rol === 'medico' ? 'Médico' : 'Recepción'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">{currentUser.email}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-500">Suscripción:</span>
                      <span className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-md ${
                        licenciaStatus.isReadOnly ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {licenciaStatus.isReadOnly ? 'Solo Consulta' : `${licenciaStatus.tipo} (${licenciaStatus.daysRemaining}d)`}
                      </span>
                    </div>
                  </div>

                  {/* Active Role Privilege Summary */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 text-[11px] text-slate-600 space-y-1">
                    <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider block">
                      Estación y Permisos:
                    </span>
                    {currentUser.rol === 'admin' ? (
                      <p className="text-teal-900 font-semibold leading-snug flex items-start gap-1.5">
                        <Crown size={13} className="text-amber-500 shrink-0 mt-0.5" />
                        <span>Acceso Total · Gestión Clínica, Médicos, Marcas, Licencias y Odontogramas</span>
                      </p>
                    ) : currentUser.rol === 'medico' ? (
                      <p className="text-cyan-900 font-semibold leading-snug flex items-start gap-1.5">
                        <Stethoscope size={13} className="text-cyan-600 shrink-0 mt-0.5" />
                        <span>Médico · Atención Clínica, Odontogramas, Recetas, Historia y Mi Membrete</span>
                      </p>
                    ) : (
                      <p className="text-purple-900 font-semibold leading-snug flex items-start gap-1.5">
                        <ClipboardList size={13} className="text-purple-600 shrink-0 mt-0.5" />
                        <span>Recepción · Agenda, Pacientes, Cobranza y Estados de Cuenta</span>
                      </p>
                    )}
                  </div>

                  {/* Settings & Admin Links */}
                  <div className="py-1">
                    {loggedDoctor && (
                      <button
                        type="button"
                        onClick={() => {
                          setMembreteTargetDoctor(loggedDoctor);
                          setShowMembreteModal(true);
                          setUserMenuOpen(false);
                        }}
                        className="w-full px-4 py-2.5 flex items-center justify-between text-cyan-900 bg-cyan-50/70 hover:bg-cyan-100 font-bold transition-colors text-left border-b border-cyan-100"
                      >
                        <div className="flex items-center space-x-2.5">
                          <Stethoscope size={15} className="text-cyan-700" />
                          <span>Mi Membrete (Sucursal Asignada)</span>
                        </div>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (currentUser.rol !== 'admin') {
                          toast.warning('Acceso restringido: La personalización de clínica, marca y sincronización está reservada para el Administrador.');
                          return;
                        }
                        setShowConfigModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center justify-between text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Settings size={15} className="text-cyan-600" />
                        <span>Personalizar Clínica & Marca</span>
                      </div>
                      {currentUser.rol !== 'admin' && (
                        <span className="text-[11px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">Solo Admin</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (currentUser.rol !== 'admin') {
                          toast.warning('Acceso restringido: La facturación y administración de licencias requiere permisos de Administrador.');
                          return;
                        }
                        setShowLicenciaModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center justify-between text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Award size={15} className="text-amber-500" />
                        <span>Licencia & Facturación</span>
                      </div>
                      {currentUser.rol !== 'admin' && (
                        <span className="text-[11px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">Solo Admin</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (currentUser.rol !== 'admin') {
                          toast.warning('Acceso restringido: La administración de sucursales requiere permisos de Administrador.');
                          return;
                        }
                        setShowSucursalesModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center justify-between text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Building2 size={15} className="text-purple-600" />
                        <span>Sucursales & Sedes</span>
                      </div>
                      {currentUser.rol !== 'admin' && (
                        <span className="text-[11px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">Solo Admin</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (currentUser.rol !== 'admin') {
                          toast.warning('Acceso restringido: La bitácora de auditoría NOM-024 y respaldos están reservados para el Administrador.');
                          return;
                        }
                        setShowComplianceModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center justify-between text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <div className="flex items-center space-x-2.5">
                        <ShieldCheck size={15} className="text-emerald-600" />
                        <span>Auditoría NOM-024 & Respaldos</span>
                      </div>
                      {currentUser.rol !== 'admin' && (
                        <span className="text-[11px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">Solo Admin</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowTourModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center space-x-2.5 text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <HelpCircle size={15} className="text-cyan-600" />
                      <span>Tour Guiado de la Aplicación</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowInfoModal(true);
                        setUserMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 flex items-center space-x-2.5 text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-colors text-left"
                    >
                      <Info size={15} className="text-cyan-600" />
                      <span>Acerca del Sistema (v{licenciaStatus.version_instalada || '2.5.0'})</span>
                    </button>
                  </div>

                  {/* Sign Out / Change User */}
                  <div className="pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full px-4 py-2 flex items-center space-x-2.5 text-rose-600 hover:bg-rose-50 transition-colors text-left font-bold"
                    >
                      <LogOut size={15} />
                      <span>Cerrar Sesión</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* 2. MAIN 3-COLUMN WORKSPACE (Responsive) */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
        {/* Left Column: Navigation Sidebar (Desktop Collapsible & Mobile Drawer) */}
        <aside className={`
          ${mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-2xl flex' : 'hidden md:flex'}
          ${sidebarCollapsed && !mobileMenuOpen ? 'md:w-[68px] px-2' : 'w-full md:w-56 lg:w-60 p-3'}
          bg-white border-r border-cyan-100 flex-col space-y-4 shrink-0 transition-all duration-200
          md:h-[calc(100vh-61px)] overflow-y-auto pb-24 scrollbar-thin
        `}>
          {mobileMenuOpen && (
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 md:hidden">
              <span className="font-black text-sm text-[#0f4c5c]">Menú de Navegación</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>
          )}

          {/* Desktop Collapse Button */}
          <div className={`hidden md:flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-2'} pt-1`}>
            {!sidebarCollapsed && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Navegación
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
              title={sidebarCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral para mayor espacio'}
              className="p-1.5 rounded-xl text-slate-400 hover:text-cyan-700 hover:bg-cyan-50 transition-colors"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>

          {/* 1. OPERACIÓN CLÍNICA */}
          <div className="space-y-1">
            {(!sidebarCollapsed || mobileMenuOpen) && (
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 px-2.5">
                {isAssistant ? 'Recepción' : 'Operación Clínica'}
              </h3>
            )}

            {!isAssistant && (
              <button
                type="button"
                title="Dashboard General"
                aria-label="Dashboard General"
                onClick={() => {
                  setActiveSection('dashboard');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold rounded-xl transition-all text-left ${
                  activeSection === 'dashboard'
                    ? 'bg-gradient-to-r from-[#0f4c5c] to-teal-800 text-white shadow-xs ring-1 ring-teal-500'
                    : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-800'
                }`}
              >
                <LayoutDashboard size={16} className={activeSection === 'dashboard' ? 'text-cyan-300 shrink-0' : 'text-teal-700 shrink-0'} />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Dashboard General</span>}
              </button>
            )}

            <button
              type="button"
              title="Calendario & Citas"
              aria-label="Calendario y Citas"
              onClick={() => {
                setActiveSection('consultas');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'justify-between px-3'} py-2 text-xs font-bold rounded-xl transition-all text-left ${
                activeSection === 'consultas'
                  ? 'bg-[#2ec4b6] text-white shadow-xs font-black'
                  : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-800'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Calendar size={16} className={activeSection === 'consultas' ? 'text-white shrink-0' : 'text-teal-600 shrink-0'} />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Calendario & Citas</span>}
              </div>
              {(!sidebarCollapsed || mobileMenuOpen) && (
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-white/20 text-current">
                  Hoy
                </span>
              )}
            </button>

            <button
              type="button"
              title="Pacientes & Expedientes"
              aria-label="Pacientes y Expedientes"
              onClick={() => {
                if (activeSection === 'dashboard' || activeSection === 'consultas') {
                  setActiveSection(isAssistant ? 'generales' : 'presupuestos');
                }
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'justify-between px-3'} py-2 text-xs font-bold rounded-xl transition-all text-left ${
                activeSection !== 'dashboard' && activeSection !== 'consultas'
                  ? 'text-white shadow-xs font-black'
                  : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-800'
              }`}
              style={
                activeSection !== 'dashboard' && activeSection !== 'consultas'
                  ? { backgroundColor: 'var(--brand-primary-dark)' }
                  : undefined
              }
            >
              <div className="flex items-center space-x-2.5">
                <Users size={16} className={activeSection !== 'dashboard' && activeSection !== 'consultas' ? 'text-white shrink-0' : 'text-cyan-700 shrink-0'} />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Pacientes & Expedientes</span>}
              </div>
              {(!sidebarCollapsed || mobileMenuOpen) && (
                <span className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full ${
                  activeSection !== 'dashboard' && activeSection !== 'consultas'
                    ? 'bg-white/25 text-white'
                    : 'bg-cyan-100 text-cyan-800'
                }`}>
                  {patients.length}
                </span>
              )}
            </button>
          </div>

          {/* 2. ALMACÉN & CATÁLOGOS (Solo Admin/Doctor) */}
          {!isAssistant && (
            <div className="space-y-1">
              {(!sidebarCollapsed || mobileMenuOpen) && (
                <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 px-2.5">
                  Almacén & Catálogos
                </h3>
              )}

              <button
                type="button"
                title="Inventarios Pro"
                aria-label="Inventarios Pro"
                onClick={() => {
                  setShowInventarioModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold rounded-xl text-cyan-900 bg-cyan-50/70 hover:bg-cyan-100 transition-all text-left border border-cyan-200/60`}
              >
                <Package size={16} className="text-cyan-700 shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Inventarios Pro</span>}
              </button>

              <button
                type="button"
                title="Tratamientos & Precios"
                aria-label="Tratamientos y Precios"
                onClick={() => {
                  setShowTratamientosModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-semibold rounded-xl text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 transition-all text-left`}
              >
                <Stethoscope size={16} className="text-cyan-600 shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Tratamientos & Precios</span>}
              </button>
            </div>
          )}

          {/* 3. MI PERFIL & MEMBRETE MÉDICO (Para Médicos & Admin) */}
          {!isAssistant && loggedDoctor && (
            <div className="pt-2 border-t border-slate-100 space-y-1">
              {(!sidebarCollapsed || mobileMenuOpen) && (
                <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 px-2.5">
                  Perfil Profesional
                </h3>
              )}
              <button
                type="button"
                title="Mi Membrete (Sucursal)"
                aria-label="Mi Membrete por Sucursal"
                onClick={() => {
                  setMembreteTargetDoctor(loggedDoctor);
                  setShowMembreteModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold rounded-xl text-cyan-900 bg-cyan-50/80 hover:bg-cyan-100 transition-all text-left border border-cyan-200/70`}
              >
                <Stethoscope size={16} className="text-cyan-700 shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span className="truncate">Mi Membrete (Sucursal)</span>}
              </button>
            </div>
          )}

          {/* 4. CONFIGURACIÓN & LICENCIAS (Al pie del Sidebar - Solo Admin) */}
          {currentUser.rol === 'admin' && (
            <div className="pt-2 border-t border-slate-100 space-y-1">
              {(!sidebarCollapsed || mobileMenuOpen) && (
                <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 px-2.5">
                  Administración
                </h3>
              )}

              <button
                type="button"
                title="Sucursales & Sedes"
                aria-label="Sucursales y Sedes"
                onClick={() => {
                  setShowSucursalesModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold rounded-xl text-purple-900 bg-purple-50/80 hover:bg-purple-100 transition-all text-left border border-purple-200/70`}
              >
                <Building2 size={16} className="text-purple-700 shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Sucursales & Sedes</span>}
              </button>

              <button
                type="button"
                title="Personalizar Marca"
                aria-label="Personalizar Marca"
                onClick={() => {
                  setShowConfigModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold rounded-xl text-teal-900 bg-teal-50/80 hover:bg-teal-100 transition-all text-left border border-teal-200/70`}
              >
                <Settings size={16} className="text-teal-700 shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Personalizar Marca</span>}
              </button>

              <button
                type="button"
                title={licenciaStatus.isReadOnly ? 'Licencia: Modo Consulta' : 'Licencia: Activa'}
                aria-label="Licencia y Facturación"
                onClick={() => {
                  setShowLicenciaModal(true);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'justify-between px-3'} py-2 text-xs font-bold rounded-xl transition-all text-left border shadow-2xs ${
                  licenciaStatus.isReadOnly
                    ? 'text-rose-900 bg-rose-50/90 border-rose-300'
                    : 'text-amber-900 bg-amber-50/80 hover:bg-amber-100 border-amber-200'
                }`}
              >
                <div className="flex items-center space-x-2.5">
                  <Award size={16} className={licenciaStatus.isReadOnly ? 'text-rose-600 animate-pulse shrink-0' : 'text-amber-600 shrink-0'} />
                  {(!sidebarCollapsed || mobileMenuOpen) && <span>Licencia</span>}
                </div>
                {(!sidebarCollapsed || mobileMenuOpen) && (
                  <span className={`text-[11px] font-bold uppercase px-1.5 py-0.5 rounded-md ${
                    licenciaStatus.isReadOnly ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                  }`}>
                    {licenciaStatus.isReadOnly ? 'Consulta' : 'Activa'}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Quick Logout button for Assistant & Doctors in Sidebar */}
          {currentUser.rol !== 'admin' && (
            <div className="pt-4 mt-auto border-t border-slate-100">
              <button
                type="button"
                title="Cerrar Sesión"
                aria-label="Cerrar Sesión"
                onClick={handleLogout}
                className={`w-full flex items-center ${sidebarCollapsed && !mobileMenuOpen ? 'justify-center px-2' : 'space-x-2.5 px-3'} py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-all`}
              >
                <LogOut size={16} className="shrink-0" />
                {(!sidebarCollapsed || mobileMenuOpen) && <span>Cerrar Sesión</span>}
              </button>
            </div>
          )}
        </aside>

        {/* Middle Column: Patient List (Responsive + Collapsible on Desktop) */}
        {activeSection !== 'consultas' && activeSection !== 'dashboard' && (
          <div className={`
            ${mobileView === 'detail' ? 'hidden' : 'flex'}
            ${patientListHidden ? 'md:hidden' : 'md:flex'}
            w-full md:w-64 lg:w-72 xl:w-80 bg-[#f8fafc] border-r border-slate-200 flex-col p-3 shrink-0
            md:h-[calc(100vh-61px)] overflow-hidden
          `}>
            {/* Top Patient List Header with Category & Doctor Filter */}
            <div className="pb-3 mb-2 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 block truncate">
                    Expedientes Clínicos
                  </span>
                  {activeLocationFilter !== 'all' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 truncate">
                      <MapPin size={11} className="shrink-0" />
                      {locations.find(l => l.id === activeLocationFilter)?.nombre.replace('KoneneKoh ', '')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[11px] font-black text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full">
                    {displayedPatients.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPatientListHidden(true)}
                    aria-label="Ocultar lista de pacientes para ampliar espacio"
                    title="Ocultar lista de pacientes (ampliar expediente)"
                    className="hidden md:inline-flex p-1 text-slate-400 hover:text-cyan-700 hover:bg-slate-200/70 rounded-lg transition-colors"
                  >
                    <PanelLeftClose size={15} />
                  </button>
                </div>
              </div>

              {/* Filter Patients by Assigned Doctor (Recepción & Admin) */}
              {doctors.length > 0 && (
                <div className="flex items-center space-x-1.5 bg-white border border-slate-200 rounded-xl px-2 py-1 shadow-2xs">
                  <Stethoscope size={13} className="text-cyan-600 shrink-0" />
                  <select
                    value={doctorFilterPatientList}
                    onChange={(e) => {
                      const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                      setDoctorFilterPatientList(val);
                    }}
                    className="w-full text-[11px] font-bold text-slate-700 bg-transparent focus:outline-none truncate cursor-pointer"
                    title="Filtrar pacientes por médico asignado"
                    aria-label="Filtrar pacientes por médico"
                  >
                    <option value="all">Todos los Médicos ({patients.length})</option>
                    {doctors.filter(d => d.activo === 1).map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.nombre} ({patients.filter(p => p.doctor_id === doc.id).length})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Quick Category Filter Pills */}
              <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPatientFilterType('all')}
                  className={`py-1 rounded-lg transition-all ${
                    patientFilterType === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos ({patients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPatientFilterType('minors')}
                  className={`py-1 rounded-lg transition-all inline-flex items-center justify-center gap-1 ${
                    patientFilterType === 'minors'
                      ? 'bg-white text-amber-900 shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Baby size={12} />
                  <span>Menores</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPatientFilterType('adults')}
                  className={`py-1 rounded-lg transition-all ${
                    patientFilterType === 'adults'
                      ? 'bg-white text-slate-900 shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Adultos
                </button>
              </div>
            </div>

            {/* Patient Cards List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 px-2.5 py-1.5 pb-24 scrollbar-thin">
              {loading ? (
                <div className="space-y-2.5 py-2">
                  {[1, 2, 3, 4, 5].map((skeletonIdx) => (
                    <div key={skeletonIdx} className="p-3 rounded-2xl border border-slate-200 bg-white animate-pulse flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-slate-200 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 bg-slate-200 rounded w-3/4" />
                        <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : displayedPatients.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">No se encontraron pacientes para este filtro.</div>
              ) : (
                displayedPatients.map((p) => {
                  const isSelected = p.id === selectedPatientId;
                  const isMinor = isMinorPatient(p.fecha_nacimiento);
                  const patientAge = calculatePatientAge(p.fecha_nacimiento);
                  const patDocName = doctors.find(d => d.id === p.doctor_id)?.nombre || p.doctor_nombre;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSelectedPatientId(p.id);
                        setMobileView('detail');
                      }}
                      className={`relative overflow-hidden p-3 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between group ${
                        isSelected
                          ? 'bg-[var(--brand-primary-soft)] border-[var(--brand-primary)] shadow-sm'
                          : 'bg-white border-slate-200 hover:border-cyan-300 hover:shadow-2xs'
                      }`}
                    >
                      {/* Active indicator bar on the left edge */}
                      {isSelected && (
                        <div
                          className="absolute left-0 top-2.5 bottom-2.5 w-1.5 rounded-r-full shadow-xs"
                          style={{ backgroundColor: 'var(--brand-primary)' }}
                        />
                      )}

                      <div className="flex items-center space-x-3 min-w-0 pl-1">
                        <div className="relative shrink-0">
                          <img
                            src={getPatientAvatarUrl(p)}
                            alt={p.nombre}
                            className="w-11 h-11 rounded-full object-cover ring-2 ring-slate-100 shadow-2xs"
                          />
                          <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${
                            p.activo === 1 ? 'bg-emerald-500' : 'bg-rose-500'
                          }`} />
                        </div>

                        <div className="min-w-0">
                          <div className={`text-xs font-black truncate ${
                            isSelected ? 'text-[var(--brand-primary-dark)]' : 'text-slate-900 group-hover:text-cyan-800'
                          }`}>
                            {p.nombre}
                          </div>
                          <div className="flex items-center space-x-1.5 mt-1 flex-wrap gap-y-0.5">
                            <span className="text-[11px] text-slate-500 font-mono font-bold bg-slate-100 px-1.5 py-0.2 rounded">
                              #{p.expediente}
                            </span>
                            {isMinor ? (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.2 rounded">
                                <Baby size={11} />
                                {patientAge > 0 ? `${patientAge}a` : 'Menor'}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                                {patientAge > 0 ? `${patientAge}a` : 'Adulto'}
                              </span>
                            )}
                            {p.location_codigo && (
                              <span 
                                className="text-[11px] font-bold px-1.5 py-0.2 rounded"
                                style={{ 
                                  backgroundColor: `${p.location_color || '#8b5cf6'}18`, 
                                  color: p.location_color || '#7c3aed' 
                                }}
                              >
                                {p.location_codigo}
                              </span>
                            )}
                          </div>
                          {patDocName && (
                            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-800 truncate mt-1 max-w-full">
                              <Stethoscope size={11} className="shrink-0" />
                              <span className="truncate">{patDocName}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      {!isAssistant && (
                        <button
                          type="button"
                          onClick={(e) => handleDeletePatient(p.id, e)}
                          className="p-1.5 text-slate-300 hover:text-rose-600 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                          title="Eliminar paciente"
                          aria-label={`Eliminar paciente ${p.nombre}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Main Detail Workspace Panel (Responsive: full width on mobile) */}
        <main className={`
          flex-1 p-3 sm:p-5 md:p-6 overflow-y-auto md:h-[calc(100vh-61px)] min-w-0 pb-24 scrollbar-thin
          ${mobileView === 'list' && activeSection !== 'consultas' && activeSection !== 'dashboard' ? 'hidden md:block' : 'block'}
        `}>
          {/* Mobile Back Button */}
          {mobileView === 'detail' && activeSection !== 'consultas' && activeSection !== 'dashboard' && (
            <div className="md:hidden pb-3 mb-3 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className="text-xs font-bold text-cyan-700 flex items-center space-x-1 hover:underline"
              >
                <ChevronLeft size={16} />
                <span>Volver a la Lista de Pacientes</span>
              </button>
            </div>
          )}

          {/* Section Renderers */}
          <ErrorBoundary key={`${activeSection}-${selectedPatientId || 'none'}`} sectionTitle={activeSection}>
          {activeSection === 'dashboard' && !isAssistant ? (
            <DashboardModule
              locations={locations}
              activeLocationId={activeLocationFilter}
              onSelectLocation={(locId: string | number) => {
                handleLocationChange(locId === 'all' ? 'all' : Number(locId));
              }}
              onNavigateToCalendar={() => {
                setActiveSection('consultas');
              }}
              onNavigateToInventario={() => {
                setShowInventarioModal(true);
              }}
              onNavigateToPatient={(patientId: number) => {
                setSelectedPatientId(patientId);
                setActiveSection('presupuestos');
              }}
            />
          ) : activeSection === 'consultas' || (activeSection === 'dashboard' && isAssistant) ? (
            <Suspense fallback={<ModuleLoadingFallback />}>
              <ConsultasModule
                patients={patients}
                selectedPatient={selectedPatient}
                locations={locations}
                currentLocationId={activeLocationFilter}
                clinicaConfig={clinicaConfig}
                onSelectPatient={(id) => {
                  setSelectedPatientId(id);
                  setActiveSection(isAssistant ? 'generales' : 'presupuestos');
                }}
              />
            </Suspense>
          ) : selectedPatient ? (
            <div className="space-y-4 animate-in fade-in">
              {/* Header de Identificación del Paciente y Menú Interno de Pestañas */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                {/* 1. Tarjeta Resumen del Paciente (Inspirado en la Tarjeta Médica de Referencia) */}
                <div className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 bg-white border-b border-slate-100">
                  <div className="flex items-center space-x-4 min-w-0">
                    {patientListHidden && (
                      <button
                        type="button"
                        onClick={() => setPatientListHidden(false)}
                        aria-label="Mostrar lista de pacientes"
                        title="Mostrar columna de pacientes"
                        className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-cyan-50 hover:border-cyan-300 text-xs font-bold text-slate-700 transition-colors shrink-0"
                      >
                        <PanelRightOpen size={15} className="text-cyan-700" />
                        <span>Pacientes</span>
                      </button>
                    )}
                    <div className="relative shrink-0">
                      <img
                        src={getPatientAvatarUrl(selectedPatient)}
                        alt={selectedPatient.nombre}
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-4 ring-[#00b4d8]/20 shadow-md"
                      />
                      <span className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white ${
                        selectedPatient.activo === 1 ? 'bg-emerald-500' : 'bg-rose-500'
                      }`} />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                        <h2 className="text-lg sm:text-2xl font-black text-slate-900 leading-tight">
                          {selectedPatient.nombre}
                        </h2>
                        {isMinorPatient(selectedPatient.fecha_nacimiento) ? (
                          <span className="text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-lg inline-flex items-center space-x-1 shadow-2xs">
                            <Baby size={12} className="text-amber-700" />
                            <span>Menor ({calculatePatientAge(selectedPatient.fecha_nacimiento)} años)</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-lg">
                            Adulto ({calculatePatientAge(selectedPatient.fecha_nacimiento)} años)
                          </span>
                        )}
                        {selectedPatient.location_codigo && (
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-lg inline-flex items-center gap-1"
                            style={{
                              backgroundColor: `${selectedPatient.location_color || '#0077b6'}15`,
                              color: selectedPatient.location_color || '#0077b6'
                            }}
                          >
                            <MapPin size={11} />
                            {selectedPatient.location_nombre || selectedPatient.location_codigo}
                          </span>
                        )}
                        {(doctors.find(d => d.id === selectedPatient.doctor_id)?.nombre || selectedPatient.doctor_nombre) && (
                          <span className="text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-lg inline-flex items-center space-x-1">
                            <Stethoscope size={11} className="text-indigo-600" />
                            <span>
                              {doctors.find(d => d.id === selectedPatient.doctor_id)?.nombre || selectedPatient.doctor_nombre}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-3 text-xs text-slate-500 mt-1.5 flex-wrap gap-y-1">
                        <span className="font-mono font-bold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2.5 py-0.5 rounded-lg text-xs">
                          Expediente: #{selectedPatient.expediente}
                        </span>
                        {selectedPatient.telefono && (
                          <span className="flex items-center space-x-1 text-slate-600 font-semibold">
                            <Phone size={12} className="text-slate-400" />
                            <span>{selectedPatient.telefono}</span>
                          </span>
                        )}
                        {isMinorPatient(selectedPatient.fecha_nacimiento) && selectedPatient.padre_tutor && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-amber-900 font-bold truncate max-w-xs sm:max-w-md bg-amber-50 px-2.5 py-0.5 rounded-lg border border-amber-200">
                            <Users size={12} className="text-amber-700 shrink-0" />
                            <span>Tutor: {selectedPatient.padre_tutor}</span>
                          </span>
                        )}
                      </div>

                      {/* 3 Botones Circulares de Acción Rápida */}
                      <div className="flex items-center space-x-2 mt-3">
                        {/* Green Phone Circle */}
                        {selectedPatient.telefono ? (
                          <a
                            href={`tel:${selectedPatient.telefono.replace(/\D/g, '')}`}
                            aria-label={`Llamar a ${selectedPatient.nombre}`}
                            className="w-8 h-8 rounded-full bg-[#10b981] hover:bg-emerald-600 text-white flex items-center justify-center shadow-xs transition-transform hover:scale-110"
                            title={`Llamar a ${selectedPatient.nombre} (${selectedPatient.telefono})`}
                          >
                            <Phone size={14} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            aria-label="Sin teléfono registrado"
                            onClick={() => toast.info('No hay teléfono registrado para este paciente')}
                            className="w-8 h-8 rounded-full bg-slate-200 text-slate-400 flex items-center justify-center shadow-2xs opacity-60 cursor-not-allowed"
                            title="Sin teléfono"
                          >
                            <Phone size={14} />
                          </button>
                        )}

                        {/* Sky Blue WhatsApp Circle */}
                        {selectedPatient.celular || selectedPatient.telefono ? (
                          <button
                            type="button"
                            onClick={() => {
                              const msg = renderWhatsAppTemplate(
                                clinicaConfig.whatsapp_tpl_saludo,
                                'whatsapp_tpl_saludo',
                                {
                                  paciente: selectedPatient.nombre,
                                  clinica: clinicaConfig.nombre_comercial,
                                  telefono: clinicaConfig.telefono,
                                  expediente: selectedPatient.expediente,
                                }
                              );
                              const url = buildWhatsAppUrl(selectedPatient.celular || selectedPatient.telefono, msg);
                              if (url) window.open(url, '_blank');
                            }}
                            className="w-8 h-8 rounded-full bg-[#00b4d8] hover:bg-[#0096c7] text-white flex items-center justify-center shadow-xs transition-transform hover:scale-110"
                            title="Enviar mensaje por WhatsApp"
                          >
                            <MessageSquare size={14} />
                          </button>
                        ) : null}

                        {/* Email Circle */}
                        {selectedPatient.email && (
                          <a
                            href={`mailto:${selectedPatient.email}`}
                            className="w-8 h-8 rounded-full bg-slate-700 hover:bg-slate-800 text-white flex items-center justify-center shadow-xs transition-transform hover:scale-110"
                            title={`Enviar correo electrónico a ${selectedPatient.email}`}
                          >
                            <Mail size={14} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Quick actions */}
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setActiveSection('consultas')}
                      className="px-3.5 py-2 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-xs font-bold rounded-xl transition-all shadow-2xs flex items-center space-x-1.5"
                    >
                      <Calendar size={14} />
                      <span>Agendar Cita</span>
                    </button>

                    {!isAssistant && (
                      <button
                        type="button"
                        onClick={() => setActiveSection('recetas')}
                        className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl transition-all shadow-2xs flex items-center space-x-1.5"
                      >
                        <Pill size={14} />
                        <span>Nueva Receta</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Menús del Paciente (Subnavegación unificada, con restricciones de rol) */}
                <div className="border-t border-slate-100 bg-slate-50/80 p-1 sm:p-1.5 overflow-x-auto scrollbar-thin">
                  <div className="flex items-center gap-1.5 min-w-max">
                    <button
                      type="button"
                      onClick={() => setActiveSection('generales')}
                      className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                        activeSection === 'generales'
                          ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                          : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                      }`}
                    >
                      <User size={15} className={activeSection === 'generales' ? 'text-white' : 'text-cyan-700'} />
                      <span>Datos Generales</span>
                    </button>

                    {!isAssistant && (
                      <button
                        type="button"
                        onClick={() => setActiveSection('diagnosticos')}
                        className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                          activeSection === 'diagnosticos'
                            ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                            : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                        }`}
                      >
                        <Stethoscope size={15} className={activeSection === 'diagnosticos' ? 'text-white' : 'text-[#0D9488]'} />
                        <span>Diagnóstico</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveSection('presupuestos')}
                      className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                        activeSection === 'presupuestos'
                          ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                          : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                      }`}
                    >
                      <Wallet size={15} className={activeSection === 'presupuestos' ? 'text-white' : 'text-teal-600'} />
                      <span>{isAssistant ? 'Presupuesto' : 'Odontograma & Presupuesto'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSection('recetas')}
                      className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                        activeSection === 'recetas'
                          ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                          : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                      }`}
                    >
                      <Pill size={15} className={activeSection === 'recetas' ? 'text-white' : 'text-emerald-600'} />
                      <span>{isAssistant ? 'Recetas (Imprimir)' : 'Recetas Médicas'}</span>
                    </button>

                    {!isAssistant && (
                      <button
                        type="button"
                        onClick={() => setActiveSection('antecedentes')}
                        className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                          activeSection === 'antecedentes'
                            ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                            : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                        }`}
                      >
                        <Clipboard size={15} className={activeSection === 'antecedentes' ? 'text-white' : 'text-purple-600'} />
                        <span>Historial Médico</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveSection('pagos')}
                      className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                        activeSection === 'pagos'
                          ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                          : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                      }`}
                    >
                      <Banknote size={15} className={activeSection === 'pagos' ? 'text-white' : 'text-teal-600'} />
                      <span>Estado de Cuenta & Pagos</span>
                    </button>

                    {!isAssistant && (
                      <button
                        type="button"
                        onClick={() => setActiveSection('notas')}
                        className={`flex items-center space-x-1.5 sm:space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 shadow-2xs ${
                          activeSection === 'notas'
                            ? 'bg-[#00b4d8] text-white shadow-xs font-black'
                            : 'text-slate-700 bg-white hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                        }`}
                      >
                        <MessageSquare size={15} className={activeSection === 'notas' ? 'text-white' : 'text-slate-600'} />
                        <span>Notas de Evolución</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Sub-módulo Activo del Paciente */}
              <div>
                {activeSection === 'generales' && (
                  <GeneralesModule
                    patient={selectedPatient}
                    locations={locations}
                    doctors={doctors}
                    clinicaConfig={clinicaConfig}
                    onUpdatePatient={(upd) => {
                      setPatients(patients.map(p => p.id === upd.id ? upd : p));
                    }}
                  />
                )}

                {activeSection === 'diagnosticos' && (
                  <Suspense fallback={<ModuleLoadingFallback />}>
                    <DiagnosticosModule
                      patient={selectedPatient}
                      doctors={doctors}
                      loggedDoctor={loggedDoctor}
                      currentUser={currentUser}
                      isAssistant={isAssistant}
                    />
                  </Suspense>
                )}

                {activeSection === 'antecedentes' && (
                  !isAssistant ? (
                    <Suspense fallback={<ModuleLoadingFallback />}>
                      <AntecedentesModule patient={selectedPatient} />
                    </Suspense>
                  ) : (
                    <div className="bg-white rounded-3xl p-8 border border-purple-200 text-center space-y-2">
                      <Lock size={32} className="mx-auto text-purple-600 mb-1" />
                      <h4 className="text-sm font-bold text-slate-800">Historial Médico Restringido</h4>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Por confidencialidad sanitaria (NOM-004-SSA3), los antecedentes patológicos y la historia clínica están reservados al Odontólogo tratante.
                      </p>
                    </div>
                  )
                )}

                {activeSection === 'presupuestos' && (
                  <PresupuestosModule
                    patient={selectedPatient}
                    tratamientos={tratamientos}
                    clinicaConfig={effectivePatientConfig}
                    isAssistant={isAssistant}
                    onRefreshAll={loadInitialData}
                  />
                )}

                {activeSection === 'recetas' && (
                  <Suspense fallback={<ModuleLoadingFallback />}>
                    <RecetasModule
                      patient={selectedPatient}
                      clinicaConfig={clinicaConfig}
                      locations={locations}
                      doctors={doctors}
                      loggedDoctor={loggedDoctor}
                      isAssistant={isAssistant}
                      onRefreshAll={loadInitialData}
                    />
                  </Suspense>
                )}

                {activeSection === 'pagos' && (
                  <PagosModule patient={selectedPatient} />
                )}

                {activeSection === 'notas' && (
                  <Suspense fallback={<ModuleLoadingFallback />}>
                    <NotasModule
                      patient={selectedPatient}
                      clinicaConfig={clinicaConfig}
                      locations={locations}
                      doctors={doctors}
                      loggedDoctor={loggedDoctor}
                      currentUser={currentUser}
                      isAssistant={isAssistant}
                    />
                  </Suspense>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-12 text-center text-slate-400">
              Selecciona o crea un paciente para visualizar su expediente clínico.
            </div>
          )}
          </ErrorBoundary>
        </main>
      </div>

      {/* 3. FOOTER */}
      <footer className="bg-white/85 backdrop-blur-md border-t border-[#D9E8EC] px-4 sm:px-6 py-2 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <span className="text-base">🦉</span>
          <span className="font-extrabold text-[#0F3D4C]">Byterah</span>
          <span>• KoneneKoh SmileMaker Dental Suite Web 2.0 Pro</span>
        </div>
        <div className="flex items-center space-x-3 text-[#0D9488] font-semibold text-[11px]">
          <span>Notación FDI (Adulto & Pediátrico)</span>
          <span>•</span>
          <span>Base de Datos SQLite Sincronizada</span>
        </div>
      </footer>

      {/* MODAL: INVENTARIO PROFESIONAL & KARDEX */}
      {showInventarioModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 animate-in fade-in">
          <div className="max-w-6xl w-full">
            <Suspense fallback={<ModuleLoadingFallback />}>
              <InventarioModule
                locations={locations}
                currentLocationId={activeLocationFilter}
                onClose={() => setShowInventarioModal(false)}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* MODAL: CATÁLOGO DE TRATAMIENTOS */}
      {showTratamientosModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 animate-in fade-in">
          <div className="max-w-4xl w-full">
            <Suspense fallback={<ModuleLoadingFallback />}>
              <TratamientosModule
                tratamientos={tratamientos}
                onRefresh={loadInitialData}
                onClose={() => setShowTratamientosModal(false)}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* MODAL: PADRES / TUTORES */}
      {showParentsModal && selectedPatient && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-800 flex items-center space-x-2">
                <Users size={20} className="text-cyan-600" />
                <span>Datos del Padre o Tutor</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowParentsModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre del Tutor</label>
                <input
                  type="text"
                  value={selectedPatient.padre_tutor || ''}
                  onChange={(e) => {
                    const upd = { ...selectedPatient, padre_tutor: e.target.value };
                    setPatients(patients.map(p => p.id === upd.id ? upd : p));
                  }}
                  className="w-full text-xs border border-slate-300 rounded-xl p-2.5"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Teléfono Tutor</label>
                <input
                  type="text"
                  value={selectedPatient.celular || ''}
                  readOnly
                  className="w-full text-xs border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-slate-600"
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={async () => {
                  await api.updatePatient(selectedPatient.id, selectedPatient);
                  setShowParentsModal(false);
                }}
                className="px-4 py-2 bg-cyan-600 text-white text-xs font-bold rounded-xl"
              >
                Guardar Tutor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NUEVO PACIENTE */}
      {showNewPatientModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-black text-base text-slate-800 flex items-center space-x-2">
                <UserPlus size={20} className="text-cyan-600" />
                <span>Registrar Nuevo Paciente</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNewPatientModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre Completo *</label>
                <input
                  type="text"
                  placeholder="Ej. Santiago Morales Ramos"
                  value={newNombre}
                  onChange={(e) => setNewNombre(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-xl p-2.5 font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de Nacimiento</label>
                  <input
                    type="date"
                    value={newFechaNac}
                    onChange={(e) => setNewFechaNac(e.target.value)}
                    className="w-full text-xs border border-slate-300 rounded-xl p-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Género (Avatar Predeterminado)</label>
                  <select
                    value={newGenero}
                    onChange={(e) => setNewGenero(e.target.value as 'Femenino' | 'Masculino' | '')}
                    className="w-full text-xs font-bold border border-slate-300 rounded-xl p-2.5 bg-white"
                  >
                    <option value="">Sin especificar</option>
                    <option value="Femenino">Mujer (Femenino)</option>
                    <option value="Masculino">Hombre (Masculino)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Celular / WhatsApp</label>
                  <input
                    type="text"
                    placeholder="4421234567"
                    value={newTelefono}
                    onChange={(e) => setNewTelefono(e.target.value)}
                    className="w-full text-xs border border-slate-300 rounded-xl p-2.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Padre / Tutor</label>
                  <input
                    type="text"
                    placeholder="Nombre del padre o madre"
                    value={newTutor}
                    onChange={(e) => setNewTutor(e.target.value)}
                    className="w-full text-xs border border-slate-300 rounded-xl p-2.5"
                  />
                </div>
              </div>

              {/* Sucursal y Médico Tratante Asignado */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {locations.length > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                      <Building2 size={13} className="text-purple-600" />
                      <span>Clínica / Sucursal Asignada *</span>
                    </label>
                    <select
                      value={newLocationId}
                      onChange={(e) => setNewLocationId(Number(e.target.value))}
                      className="w-full text-xs font-bold border border-purple-300 rounded-xl p-2.5 bg-purple-50/40 text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.nombre} ({loc.codigo})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {doctors.filter(d => d.activo !== 0).length > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                      <Stethoscope size={13} className="text-cyan-600" />
                      <span>Médico Tratante Asignado *</span>
                    </label>
                    <select
                      value={newDoctorId}
                      onChange={(e) => setNewDoctorId(Number(e.target.value))}
                      className="w-full text-xs font-bold border border-cyan-300 rounded-xl p-2.5 bg-cyan-50/40 text-cyan-950 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    >
                      {doctors.filter(d => d.activo !== 0).map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowNewPatientModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreatePatient}
                className="px-5 py-2 text-xs font-bold bg-[#0077b6] text-white hover:bg-[#023e8a] rounded-xl shadow-sm"
              >
                Crear Paciente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: INFORMACIÓN CLÍNICA */}
      {showInfoModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-cyan-100 text-cyan-700 flex items-center justify-center mx-auto shadow-sm">
                <Sparkles size={26} />
              </div>
              <h3 className="font-extrabold text-lg text-[#0f4c5c]">KoneneKoh Smile Maker</h3>
              <p className="text-xs text-slate-500 font-medium">
                Sistema Integral de Gestión Clínica Odontológica & Odontopediatría
              </p>
            </div>
            <div className="bg-cyan-50/60 p-4 rounded-2xl border border-cyan-100 text-xs text-slate-700 space-y-2">
              <div><strong>Ubicación:</strong> Corregidora, Querétaro, México</div>
              <div><strong>Versión:</strong> 2.0 Web Pro (Migrado desde FileMaker)</div>
              <div><strong>Odontograma:</strong> Notación FDI (Adulto, Pediátrico y Mixto)</div>
              <div><strong>Módulos:</strong> Calendario de Citas, Presupuestos Dinámicos, Pagos, Inventario Kardex</div>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="px-6 py-2 bg-cyan-600 text-white text-xs font-bold rounded-xl"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PERSONALIZACIÓN DE CLÍNICA & LOGOTIPO */}
      {showConfigModal && (
        <Suspense fallback={null}>
          <ConfiguracionClinicaModal
            isOpen={showConfigModal}
            onClose={() => setShowConfigModal(false)}
            initialConfig={clinicaConfig}
            onSaveConfig={handleSaveClinicaConfig}
            licenciaStatus={licenciaStatus}
            onOpenLicencia={() => {
              setShowConfigModal(false);
              setShowLicenciaModal(true);
            }}
            locations={locations}
            onDoctorsUpdated={() => loadInitialData()}
            onEditDoctorMembrete={(doc) => {
              setMembreteTargetDoctor(doc);
              setShowMembreteModal(true);
            }}
            onOpenTour={() => setShowTourModal(true)}
          />
        </Suspense>
      )}

      {/* MODAL: MEMBRETE PERSONALIZADO POR MÉDICO Y SUCURSAL */}
      {showMembreteModal && (
        <Suspense fallback={null}>
          <DoctorMembreteModal
            isOpen={showMembreteModal}
            onClose={() => {
              setShowMembreteModal(false);
              setMembreteTargetDoctor(null);
            }}
            doctor={membreteTargetDoctor || loggedDoctor}
            locations={locations}
            clinicaConfig={clinicaConfig}
            onSaved={() => loadInitialData()}
          />
        </Suspense>
      )}

      {/* MODAL: ADMINISTRACIÓN DE SUCURSALES & SEDES */}
      {showSucursalesModal && (
        <Suspense fallback={null}>
          <SucursalesAdminModal
            isOpen={showSucursalesModal}
            onClose={() => setShowSucursalesModal(false)}
            onLocationsUpdated={handleLocationsUpdated}
          />
        </Suspense>
      )}

      {/* MODAL: ADMINISTRACIÓN DE LICENCIAS & PASARELA DE PAGOS */}
      {showLicenciaModal && (
        <Suspense fallback={null}>
          <LicenciaAdminModal
            isOpen={showLicenciaModal}
            onClose={() => setShowLicenciaModal(false)}
            licenciaStatus={licenciaStatus}
            onLicenseUpdated={loadInitialData}
          />
        </Suspense>
      )}

      {/* MODAL: AUDITORÍA INMUTABLE NOM-024 & RESPALDOS AUTOMÁTICOS */}
      {showComplianceModal && (
        <Suspense fallback={null}>
          <ComplianceAuditModal
            isOpen={showComplianceModal}
            onClose={() => setShowComplianceModal(false)}
          />
        </Suspense>
      )}

      {/* MODAL: CONFIGURACIÓN INICIAL DE LA CLÍNICA (ANTES DEL TOUR) */}
      {showInitialSetupModal && (
        <Suspense fallback={null}>
          <InitialSetupWizardModal
            isOpen={showInitialSetupModal}
            onComplete={() => {
              setShowInitialSetupModal(false);
              try {
                localStorage.setItem('konenekoh_initial_setup_done', 'true');
                const seenKey = `konenekoh_tour_seen_${currentUser.username}`;
                if (!localStorage.getItem(seenKey)) {
                  setShowTourModal(true);
                }
              } catch {
                setShowTourModal(true);
              }
            }}
            initialConfig={clinicaConfig}
            locations={locations}
            currentUser={currentUser}
            licenciaStatus={licenciaStatus}
            onSaveConfig={handleSaveClinicaConfig}
            onRefreshData={() => loadInitialData(activeLocationFilter)}
            onOpenLicencia={() => {
              setShowInitialSetupModal(false);
              setShowLicenciaModal(true);
            }}
          />
        </Suspense>
      )}

      {/* MODAL: TOUR INTERACTIVO DE PRIMERA VEZ Y GUÍA DE REFERENCIA */}
      {showTourModal && (
        <Suspense fallback={null}>
          <OnboardingTourModal
            isOpen={showTourModal}
            onClose={() => {
              setShowTourModal(false);
              try {
                localStorage.setItem(`konenekoh_tour_seen_${currentUser.username}`, 'true');
              } catch {
                // ignore
              }
            }}
            currentUser={currentUser}
            onNavigateSection={(section) => {
              if (section === 'consultas') setActiveSection('consultas');
              else if (section === 'dashboard') setActiveSection('dashboard');
              else if (section === 'productos') setShowInventarioModal(true);
              else if (section === 'tratamientos') setShowTratamientosModal(true);
              else setActiveSection('generales');
            }}
            onSelectGuidePatient={() => {
              const guidePat = patients.find(
                (p) => p.expediente === 'EXP-GUIA-001' || p.nombre.includes('Paciente de Prueba')
              );
              if (guidePat) {
                setSelectedPatientId(guidePat.id);
                setActiveSection('generales');
                setMobileView('detail');
              } else {
                setActiveSection('generales');
              }
            }}
          />
        </Suspense>
      )}

      <PatientQuickSearchModal
        isOpen={showQuickSearch}
        onClose={() => setShowQuickSearch(false)}
        patients={patients}
        doctors={doctors}
        onSelectPatient={(patient) => {
          setSelectedPatientId(patient.id);
          if (activeSection === 'dashboard' || activeSection === 'consultas') {
            setActiveSection(isAssistant ? 'generales' : 'presupuestos');
          }
          setMobileView('detail');
        }}
      />
    </div>
  );
}
