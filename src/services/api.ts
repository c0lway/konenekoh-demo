import { 
  Patient, Antecedentes, Presupuesto, PresupuestoItem, 
  PagosSummary, Pago, Producto, MovimientoInventario, 
  Tratamiento, Consentimiento, OdontogramState, Consulta,
  Location, DashboardData, ClinicaConfig, RecetaMedica,
  LicenciaStatus, SoftwareUpdateInfo, Doctor, DisponibilidadResult, UserAccount,
  NotaEvolucion, AuditLogEntry, AuditIntegrityStatus, BackupEntry,
  SchemaMigrationEntry, ClinicalUploadResponse, CatalogoCie10, PacienteDiagnostico, TipoDiagnostico
} from '../types';

import { mockStorage } from './mockStorage';
import { version as APP_VERSION } from '../../package.json';

export const isDemoHost = typeof window !== 'undefined' && (
  window.location.hostname.includes('github.io') ||
  window.location.hostname.includes('vercel.app') ||
  window.location.hostname.includes('netlify.app') ||
  window.location.search.includes('demo=true') ||
  window.location.pathname.startsWith('/sitio/demo') ||
  window.location.pathname.startsWith('/demo') ||
  window.localStorage.getItem('FORCE_DEMO_MODE') === 'true'
);

const isLocalDemoOrigin = typeof window !== 'undefined' && (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname.startsWith('100.') ||
  window.location.hostname.startsWith('192.168.')
);

export const isLocalDemo = isDemoHost && isLocalDemoOrigin;
export const isReadOnlyDemo = isDemoHost && !isLocalDemoOrigin;

function blockDemoMutation(action?: string): never {
  throw new Error(
    action
      ? `Modo Demostración (Solo Lectura): "${action}" está deshabilitado en la versión pública de prueba.`
      : 'Modo Demostración (Solo Lectura): No se permiten modificaciones en la versión pública de prueba.'
  );
}

const BASE_URL = '/api';
export const AUTH_TOKEN_STORAGE_KEY = 'konenekoh_auth_token';
export const SESSION_USER_STORAGE_KEY = 'konenekoh_session_user';

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(SESSION_USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveProtectedMediaUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/api/uploads/') && !url.includes('token=')) {
    const token = getAuthToken();
    if (token && token !== 'KK_DEMO_TOKEN') {
      return `${url}?token=${encodeURIComponent(token)}`;
    }
  }
  return url;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  if (isReadOnlyDemo && method !== 'GET' && method !== 'HEAD') {
    blockDemoMutation();
  }
  const token = getAuthToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
  });

  if (res.status === 401) {
    clearAuthSession();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('konenekoh:auth-expired', {
          detail: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
        })
      );
    }
  } else if (res.status === 403) {
    const cloned = res.clone();
    const errBody = await cloned.json().catch(() => ({}));
    if (errBody?.code === 'ACCOUNT_BLOCKED') {
      clearAuthSession();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('konenekoh:auth-expired', {
            detail: errBody.error || 'Tu cuenta ha sido desactivada por el Administrador.',
          })
        );
      }
    }
  }

  return res;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

async function downloadProtectedFile(url: string, filename: string, fallbackError: string): Promise<void> {
  const res = await authFetch(url);
  if (!res.ok) throw new Error(fallbackError);
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
}

export const api = {
  // Ubicaciones / Sedes
  async getLocations(includeInactive?: boolean): Promise<Location[]> {
    if (isDemoHost) return mockStorage.getLocations();
    const url = includeInactive ? `${BASE_URL}/locations?all=true` : `${BASE_URL}/locations`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar ubicaciones');
    return await res.json();
  },

  async createLocation(data: Partial<Location>): Promise<Location> {
    if (isLocalDemo) return mockStorage.createLocation(data);
    if (isReadOnlyDemo) blockDemoMutation('Crear sucursal');
    const res = await authFetch(`${BASE_URL}/locations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Error al crear ubicación');
    return body;
  },

  async updateLocation(id: number, data: Partial<Location>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateLocation(id, data);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar sucursal');
    const res = await authFetch(`${BASE_URL}/locations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Error al actualizar sucursal');
    }
  },

  async deleteLocation(id: number): Promise<{ success: boolean; softDeleted?: boolean; hardDeleted?: boolean; message?: string }> {
    if (isLocalDemo) {
      mockStorage.deleteLocation(id);
      return { success: true, hardDeleted: true };
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar sucursal');
    const res = await authFetch(`${BASE_URL}/locations/${id}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Error al eliminar sucursal');
    return body;
  },

  // Configuración de la Clínica & Marca (GET es público para LoginScreen)
  async getClinicaConfig(): Promise<ClinicaConfig> {
    if (isDemoHost) return mockStorage.getConfig();
    const res = await fetch(`${BASE_URL}/config/clinica`);
    if (!res.ok) throw new Error('Error al obtener configuración de la clínica');
    return await res.json();
  },

  async updateClinicaConfig(data: Partial<ClinicaConfig>): Promise<ClinicaConfig> {
    if (isLocalDemo) return mockStorage.updateConfig(data);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar configuración de la clínica');
    const res = await authFetch(`${BASE_URL}/config/clinica`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Error al guardar configuración de la clínica');
    return body;
  },

  // Dashboard (General & Por Ubicación)
  async getDashboard(locationId?: string | number): Promise<DashboardData> {
    if (isDemoHost) return mockStorage.getDashboard(locationId);
    const url = locationId && locationId !== 'all'
      ? `${BASE_URL}/dashboard?location_id=${locationId}`
      : `${BASE_URL}/dashboard`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar métricas del dashboard');
    return await res.json();
  },

  // Pacientes
  async getPatients(search?: string, locationId?: string | number, doctorId?: string | number): Promise<Patient[]> {
    if (isDemoHost) return mockStorage.getPatients(search, locationId);
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (locationId && locationId !== 'all') params.append('location_id', String(locationId));
    if (doctorId && doctorId !== 'all') params.append('doctor_id', String(doctorId));

    const url = `${BASE_URL}/patients${params.toString() ? `?${params.toString()}` : ''}`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar pacientes');
    return await res.json();
  },

  async getPatient(id: number): Promise<Patient> {
    if (isDemoHost) {
      const p = mockStorage.getPatient(id);
      if (p) return p;
      throw new Error('Paciente no encontrado');
    }
    const res = await authFetch(`${BASE_URL}/patients/${id}`);
    if (!res.ok) throw new Error('Paciente no encontrado');
    return await res.json();
  },

  async createPatient(patient: Partial<Patient>): Promise<Patient> {
    if (isLocalDemo) return mockStorage.createPatient(patient);
    if (isReadOnlyDemo) blockDemoMutation('Registrar paciente');
    const res = await authFetch(`${BASE_URL}/patients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patient),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Error al crear paciente');
    return data;
  },

  async updatePatient(id: number, patient: Partial<Patient>): Promise<Patient> {
    if (isLocalDemo) return mockStorage.updatePatient(id, patient);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar paciente');
    const res = await authFetch(`${BASE_URL}/patients/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patient),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al actualizar paciente');
    return data;
  },

  async deletePatient(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deletePatient(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar paciente');
    const res = await authFetch(`${BASE_URL}/patients/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Error al eliminar paciente');
    }
  },

  // Antecedentes
  async getAntecedentes(patientId: number): Promise<Antecedentes> {
    if (isDemoHost) return mockStorage.getAntecedentes(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/antecedentes`);
    if (!res.ok) throw new Error('Error al obtener antecedentes');
    return res.json();
  },

  async updateAntecedentes(patientId: number, data: Partial<Antecedentes>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateAntecedentes(patientId, data);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar antecedentes médicos');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/antecedentes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al guardar antecedentes');
  },

  // Presupuestos & Odontograma
  async getPresupuestos(patientId: number): Promise<Presupuesto[]> {
    if (isDemoHost) return mockStorage.getPresupuestos(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/presupuestos`);
    if (!res.ok) throw new Error('Error al cargar presupuestos');
    return res.json();
  },

  async getPresupuesto(id: number): Promise<Presupuesto> {
    if (isDemoHost) return mockStorage.getPresupuesto(id);
    const res = await authFetch(`${BASE_URL}/presupuestos/${id}`);
    if (!res.ok) throw new Error('Error al cargar presupuesto');
    return res.json();
  },

  async createPresupuesto(patientId: number, data: {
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
  }): Promise<{ id: number; folio: string; success: boolean }> {
    if (isLocalDemo) return mockStorage.createPresupuesto(patientId, data);
    if (isReadOnlyDemo) blockDemoMutation('Crear presupuesto y odontograma');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/presupuestos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al crear presupuesto');
    return res.json();
  },

  async updatePresupuesto(id: number, data: {
    titulo?: string;
    observaciones?: string;
    total: number;
    descuento?: number;
    estado?: string;
    tipo_denticion: 'adulto' | 'pediatrico' | 'mixto';
    items: PresupuestoItem[];
    odontograma_data: OdontogramState;
  }): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updatePresupuesto(id, data);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar presupuesto');
    const res = await authFetch(`${BASE_URL}/presupuestos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al actualizar presupuesto');
  },

  async deletePresupuesto(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deletePresupuesto(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar presupuesto');
    const res = await authFetch(`${BASE_URL}/presupuestos/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error al eliminar presupuesto');
  },

  async updateItemStatus(itemId: number, estado: 'Pendiente' | 'En proceso' | 'Realizado'): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateItemStatus(itemId, estado);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar estado de tratamiento');
    const res = await authFetch(`${BASE_URL}/presupuesto-items/${itemId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    });
    if (!res.ok) throw new Error('Error al actualizar estado del tratamiento');
  },

  // Pagos
  async getPagosSummary(patientId: number): Promise<PagosSummary> {
    if (isDemoHost) return mockStorage.getPagosSummary(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/pagos`);
    if (!res.ok) throw new Error('Error al obtener estado de cuenta');
    return res.json();
  },

  async addPago(patientId: number, data: {
    presupuesto_id?: number | null;
    folio_pago?: string;
    fecha: string;
    monto: number;
    tipo_pago: string;
    notas?: string;
  }): Promise<void> {
    if (isLocalDemo) {
      mockStorage.addPago(patientId, data);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Registrar pago');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/pagos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al registrar pago');
  },

  async deletePago(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deletePago(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar pago');
    const res = await authFetch(`${BASE_URL}/pagos/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error al eliminar pago');
  },

  // Catálogos & Inventario Profesional (Multi-Ubicación & General)
  async getProductos(locationId?: string | number): Promise<Producto[]> {
    if (isDemoHost) return mockStorage.getProductos(locationId);
    const url = locationId && locationId !== 'all'
      ? `${BASE_URL}/catalogos/productos?location_id=${locationId}`
      : `${BASE_URL}/catalogos/productos`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar productos');
    return res.json();
  },

  async createProducto(producto: Partial<Producto>): Promise<Producto> {
    if (isLocalDemo) return mockStorage.createProducto(producto);
    if (isReadOnlyDemo) blockDemoMutation('Crear producto');
    const res = await authFetch(`${BASE_URL}/catalogos/productos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(producto),
    });
    if (!res.ok) throw new Error('Error al guardar producto');
    return res.json();
  },

  async updateProducto(id: number, producto: Partial<Producto>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateProducto(id, producto);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar producto');
    const res = await authFetch(`${BASE_URL}/catalogos/productos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(producto),
    });
    if (!res.ok) throw new Error('Error al actualizar producto');
  },

  async deleteProducto(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deleteProducto(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar producto');
    const res = await authFetch(`${BASE_URL}/catalogos/productos/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error al eliminar producto');
  },

  async ajustarStock(productoId: number, data: {
    cantidad_ajuste: number;
    tipo: 'Entrada' | 'Salida' | 'Ajuste';
    motivo: string;
    usuario?: string;
    location_id?: number;
  }): Promise<{ success: boolean; nuevaCantidad: number; location_id?: number }> {
    if (isLocalDemo) return mockStorage.ajustarStock(productoId, data);
    if (isReadOnlyDemo) blockDemoMutation('Ajustar inventario');
    const res = await authFetch(`${BASE_URL}/catalogos/productos/${productoId}/ajustar-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al ajustar stock');
    return res.json();
  },

  async traspasarStock(productoId: number, data: {
    origen_location_id: number;
    destino_location_id: number;
    cantidad: number;
    motivo?: string;
    usuario?: string;
  }): Promise<{
    success: boolean;
    producto_id: number;
    origen_location_id: number;
    destino_location_id: number;
    cantidad_transferida: number;
    nuevo_stock_origen: number;
  }> {
    if (isLocalDemo) return mockStorage.traspasarStock(productoId, data);
    if (isReadOnlyDemo) blockDemoMutation('Traspasar inventario');
    const res = await authFetch(`${BASE_URL}/catalogos/productos/${productoId}/traspaso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Error al procesar el traspaso entre sucursales');
    }
    return res.json();
  },

  async getMovimientosInventario(locationId?: string | number): Promise<MovimientoInventario[]> {
    if (isDemoHost) return mockStorage.getMovimientosInventario(locationId);
    const url = locationId && locationId !== 'all'
      ? `${BASE_URL}/catalogos/productos/movimientos?location_id=${locationId}`
      : `${BASE_URL}/catalogos/productos/movimientos`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar movimientos de inventario');
    return res.json();
  },

  async getTratamientos(): Promise<Tratamiento[]> {
    if (isDemoHost) return mockStorage.getTratamientos();
    const res = await authFetch(`${BASE_URL}/catalogos/tratamientos`);
    if (!res.ok) throw new Error('Error al cargar tratamientos');
    return await res.json();
  },

  async createTratamiento(trat: Partial<Tratamiento>): Promise<Tratamiento> {
    if (isLocalDemo) return mockStorage.createTratamiento(trat);
    if (isReadOnlyDemo) blockDemoMutation('Crear procedimiento');
    const res = await authFetch(`${BASE_URL}/catalogos/tratamientos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trat),
    });
    if (!res.ok) throw new Error('Error al crear tratamiento');
    return res.json();
  },

  async updateTratamiento(id: number, trat: Partial<Tratamiento>): Promise<Tratamiento> {
    if (isLocalDemo) return mockStorage.updateTratamiento(id, trat);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar procedimiento');
    const res = await authFetch(`${BASE_URL}/catalogos/tratamientos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trat),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al actualizar procedimiento');
    return data;
  },

  async deleteTratamiento(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deleteTratamiento(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar procedimiento');
    const res = await authFetch(`${BASE_URL}/catalogos/tratamientos/${id}`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al eliminar procedimiento');
  },

  // Consentimientos
  async getConsentimientos(patientId: number): Promise<Consentimiento[]> {
    if (isDemoHost) return mockStorage.getConsentimientos(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/consentimientos`);
    if (!res.ok) throw new Error('Error al cargar consentimientos');
    return res.json();
  },

  async createConsentimiento(patientId: number, data: Partial<Consentimiento>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.createConsentimiento(patientId, data);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Registrar consentimiento informado');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/consentimientos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al crear consentimiento');
  },

  // Consultas & Citas
  async getConsultas(filters?: { fecha?: string; start?: string; end?: string; location_id?: string | number } | string | number): Promise<Consulta[]> {
    const params = new URLSearchParams();
    
    if (typeof filters === 'number' || typeof filters === 'string') {
      if (filters !== 'all') {
        params.append('location_id', String(filters));
      }
    } else if (filters) {
      if (filters.fecha) params.append('fecha', filters.fecha);
      if (filters.start && filters.end) {
        params.append('start', filters.start);
        params.append('end', filters.end);
      }
      if (filters.location_id && filters.location_id !== 'all') {
        params.append('location_id', String(filters.location_id));
      }
    }

    const url = `${BASE_URL}/consultas${params.toString() ? `?${params.toString()}` : ''}`;
    if (isDemoHost) {
      const locParam = typeof filters === 'object' ? filters?.location_id : filters;
      let list = mockStorage.getConsultas(undefined, locParam);
      if (typeof filters === 'object' && filters) {
        if (filters.fecha) list = list.filter(c => c.fecha === filters.fecha);
        if (filters.start && filters.end) list = list.filter(c => c.fecha >= filters.start! && c.fecha <= filters.end!);
      }
      return list;
    }
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar consultas');
    return await res.json();
  },

  async getPatientConsultas(patientId: number): Promise<Consulta[]> {
    if (isDemoHost) return mockStorage.getConsultas(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/consultas`);
    if (!res.ok) throw new Error('Error al cargar consultas del paciente');
    return res.json();
  },

  async createConsulta(consulta: Partial<Consulta>): Promise<Consulta> {
    if (isLocalDemo) return mockStorage.createConsulta(consulta);
    if (isReadOnlyDemo) blockDemoMutation('Agendar cita');
    const res = await authFetch(`${BASE_URL}/consultas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(consulta),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Error al agendar cita');
    return data;
  },

  async updateConsulta(id: number, consulta: Partial<Consulta>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateConsulta(id, consulta);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar cita');
    const res = await authFetch(`${BASE_URL}/consultas/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(consulta),
    });
    if (!res.ok) throw new Error('Error al actualizar cita');
  },

  async deleteConsulta(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deleteConsulta(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar cita');
    const res = await authFetch(`${BASE_URL}/consultas/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error al eliminar cita');
  },

  // Google Calendar & iCal Helpers
  getCalendarFeedUrl(options?: { doctor?: string; location_id?: number | string; token?: string }): string {
    const params = new URLSearchParams();
    if (options?.token) params.append('token', options.token);
    if (options?.doctor) params.append('doctor', options.doctor);
    if (options?.location_id && options.location_id !== 'all') params.append('location_id', String(options.location_id));
    const qs = params.toString() ? `?${params.toString()}` : '';
    const base = typeof window !== 'undefined' && window.location.origin.includes('localhost') 
      ? 'http://localhost:5001/api/consultas/feed.ics'
      : `${BASE_URL}/consultas/feed.ics`;
    return `${base}${qs}`;
  },

  async rotateCalendarFeedToken(): Promise<{ success: boolean; calendar_feed_token: string }> {
    const res = await authFetch(`${BASE_URL}/config/clinica/calendar-token/rotate`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al rotar token del calendario');
    return data;
  },

  async sendPatientDocument(
    patientId: number,
    docType: 'presupuesto' | 'estado_cuenta',
    docId?: number,
    recipientEmail?: string
  ): Promise<{ success: boolean; mode: string; status: string; message: string }> {
    if (isLocalDemo) {
      return {
        success: true,
        mode: 'demo-local',
        status: 'sent',
        message: 'Simulación local: Documento marcado como enviado al correo del paciente.'
      };
    }
    if (isReadOnlyDemo) blockDemoMutation('Enviar documento por correo');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/enviar-documento`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ docType, docId, recipientEmail })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo enviar el documento por correo.');
    return data;
  },

  getGoogleCalendarUrl(consulta: Consulta): string {
    const dateStr = (consulta.fecha || new Date().toISOString().split('T')[0]).replace(/-/g, '');
    const startTimeStr = (consulta.hora_inicio || '09:00').replace(/:/g, '').padEnd(4, '0') + '00';
    const endTimeStr = (consulta.hora_fin || consulta.hora_inicio || '09:45').replace(/:/g, '').padEnd(4, '0') + '00';

    const startISO = `${dateStr}T${startTimeStr}`;
    const endISO = `${dateStr}T${endTimeStr}`;

    const title = `Cita: ${consulta.paciente_nombre || 'Paciente'} - ${consulta.motivo || 'Consulta Dental'}`;
    const details = [
      `Paciente: ${consulta.paciente_nombre || 'N/A'}`,
      `Expediente: ${consulta.paciente_expediente || 'N/A'}`,
      `Doctor: ${consulta.doctor || 'N/A'}`,
      `Sillón: ${consulta.sillon || 'N/A'}`,
      `Estado: ${consulta.estado || 'Programada'}`,
      consulta.notas ? `Notas: ${consulta.notas}` : ''
    ].filter(Boolean).join('\n');

    const location = (consulta as any).location_nombre || 'Clínica Dental KoneneKoh';

    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: `${startISO}/${endISO}`,
      details: details,
      location: location,
    });

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  },

  downloadConsultasICS(consultas: Consulta[], filename = 'agenda-citas.ics'): void {
    const formatICSDate = (fechaStr?: string, horaStr?: string) => {
      const cleanDate = (fechaStr || '2026-01-01').replace(/-/g, '');
      const cleanTime = (horaStr || '09:00').replace(/:/g, '').padEnd(4, '0') + '00';
      return `${cleanDate}T${cleanTime}`;
    };

    const cleanText = (txt?: string) => {
      if (!txt) return '';
      return String(txt)
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n')
        .trim();
    };

    const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const events = consultas.map(c => {
      const dtStart = formatICSDate(c.fecha, c.hora_inicio);
      const dtEnd = formatICSDate(c.fecha, c.hora_fin || c.hora_inicio);
      const summary = cleanText(`Cita: ${c.paciente_nombre || 'Paciente'} (${c.motivo || 'Consulta'})`);
      const description = cleanText(
        `Paciente: ${c.paciente_nombre || 'N/A'}\n` +
        `Expediente: ${c.paciente_expediente || 'N/A'}\n` +
        `Doctor: ${c.doctor || 'N/A'}\n` +
        `Sillón: ${c.sillon || 'N/A'}\n` +
        `Estado: ${c.estado || 'Programada'}\n` +
        (c.notas ? `Notas: ${c.notas}\n` : '')
      );
      const location = cleanText((c as any).location_nombre || 'Clínica Dental KoneneKoh');

      return [
        'BEGIN:VEVENT',
        `UID:consulta-${c.id}-${c.fecha}@konenekoh.com`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        `LOCATION:${location}`,
        `STATUS:${c.estado === 'Cancelada' ? 'CANCELLED' : 'CONFIRMED'}`,
        'END:VEVENT'
      ].join('\r\n');
    });

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//KoneneKoh Dental Clinic//Agenda Odontológica v1.0//ES',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Agenda KoneneKoh Dental',
      'X-WR-TIMEZONE:America/Mexico_City',
      ...events,
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    triggerBlobDownload(blob, filename);
  },

  // Recetas Médicas / Odontológicas
  async getRecetas(locationId?: string | number): Promise<RecetaMedica[]> {
    if (isDemoHost) return mockStorage.getRecetas(locationId);
    const url = locationId && locationId !== 'all' 
      ? `${BASE_URL}/recetas?location_id=${locationId}`
      : `${BASE_URL}/recetas`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar recetas');
    return res.json();
  },

  async getPatientRecetas(patientId: number): Promise<RecetaMedica[]> {
    if (isDemoHost) return mockStorage.getPatientRecetas(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/recetas`);
    if (!res.ok) throw new Error('Error al cargar recetas del paciente');
    return res.json();
  },

  async getReceta(id: number): Promise<RecetaMedica> {
    if (isDemoHost) return mockStorage.getReceta(id);
    const res = await authFetch(`${BASE_URL}/recetas/${id}`);
    if (!res.ok) throw new Error('Error al cargar receta médica');
    return res.json();
  },

  async createReceta(patientId: number, data: Partial<RecetaMedica>): Promise<RecetaMedica> {
    if (isLocalDemo) return mockStorage.createReceta(patientId, data);
    if (isReadOnlyDemo) blockDemoMutation('Generar receta médica');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/recetas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al generar receta médica');
    return res.json();
  },

  async deleteReceta(id: number, motivo?: string): Promise<any> {
    if (isLocalDemo) return mockStorage.deleteReceta(id, motivo);
    if (isReadOnlyDemo) blockDemoMutation('Anular receta médica');
    const res = await authFetch(`${BASE_URL}/recetas/${id}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo: motivo || 'Anulada por el médico prescriptor' })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al anular receta médica');
    return data;
  },

  // --- NOTAS DE EVOLUCIÓN CLÍNICA (NOM-004 / NOM-024) ---
  async getPatientNotas(patientId: number): Promise<NotaEvolucion[]> {
    if (isDemoHost) return mockStorage.getPatientNotas(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/notas`);
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.error || 'Error al cargar notas de evolución clínica');
    return data;
  },

  async createPatientNota(patientId: number, payload: Partial<NotaEvolucion> & { sellar_inmediatamente?: boolean }): Promise<NotaEvolucion> {
    if (isLocalDemo) return mockStorage.createPatientNota(patientId, payload);
    if (isReadOnlyDemo) blockDemoMutation('Crear nota de evolución');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/notas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Error al guardar nota de evolución');
    return data;
  },

  async updateNota(id: number, payload: Partial<NotaEvolucion>): Promise<NotaEvolucion> {
    if (isLocalDemo) return mockStorage.updateNota(id, payload);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar nota de evolución');
    const res = await authFetch(`${BASE_URL}/notas/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al actualizar la nota clínica');
    return data;
  },

  async sellarNota(id: number): Promise<NotaEvolucion> {
    if (isLocalDemo) return mockStorage.sellarNota(id);
    if (isReadOnlyDemo) blockDemoMutation('Sellar nota de evolución');
    const res = await authFetch(`${BASE_URL}/notas/${id}/sellar`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al sellar la nota clínica');
    return data;
  },

  async anularNota(id: number, motivo: string): Promise<NotaEvolucion> {
    if (isLocalDemo) return mockStorage.anularNota(id, motivo);
    if (isReadOnlyDemo) blockDemoMutation('Anular nota de evolución');
    const res = await authFetch(`${BASE_URL}/notas/${id}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al anular la nota clínica');
    return data;
  },

  // --- CATÁLOGO CIE-10 ODONTOLÓGICO & DIAGNÓSTICOS (NOM-004 / NOM-013 / NOM-024) ---
  async searchCie10(q?: string, limit = 150): Promise<CatalogoCie10[]> {
    if (isDemoHost) return mockStorage.searchCie10(q, limit);
    const params = new URLSearchParams();
    if (q && q.trim()) params.set('q', q.trim());
    params.set('limit', String(limit));
    const res = await authFetch(`${BASE_URL}/catalogo-cie10?${params.toString()}`);
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.error || 'Error al consultar catálogo CIE-10');
    return data;
  },

  async getPatientDiagnosticos(patientId: number): Promise<PacienteDiagnostico[]> {
    if (isDemoHost) return mockStorage.getPatientDiagnosticos(patientId);
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/diagnosticos`);
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.error || 'Error al cargar diagnósticos del paciente');
    return data;
  },

  async createPatientDiagnostico(
    patientId: number,
    payload: {
      catalogo_cie10_id?: number;
      codigo?: string;
      organo_dentario_fdi?: string | null;
      notas_clinicas: string;
      tipo_diagnostico: TipoDiagnostico | string;
      fecha_registro?: string;
      odontologo_id?: number | null;
      odontologo_nombre?: string;
    }
  ): Promise<PacienteDiagnostico> {
    if (isLocalDemo) return mockStorage.createPatientDiagnostico(patientId, payload);
    if (isReadOnlyDemo) blockDemoMutation('Registrar diagnóstico CIE-10');
    const res = await authFetch(`${BASE_URL}/patients/${patientId}/diagnosticos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al registrar diagnóstico CIE-10');
    return data;
  },

  async updateDiagnostico(
    id: number,
    payload: Partial<{
      catalogo_cie10_id: number;
      codigo: string;
      organo_dentario_fdi: string | null;
      notas_clinicas: string;
      tipo_diagnostico: TipoDiagnostico | string;
      fecha_registro: string;
    }>
  ): Promise<PacienteDiagnostico> {
    if (isLocalDemo) return mockStorage.updateDiagnostico(id, payload);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar diagnóstico CIE-10');
    const res = await authFetch(`${BASE_URL}/diagnosticos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al actualizar diagnóstico CIE-10');
    return data;
  },

  async deleteDiagnostico(id: number): Promise<{ success: boolean; id: number }> {
    if (isLocalDemo) return mockStorage.deleteDiagnostico(id);
    if (isReadOnlyDemo) blockDemoMutation('Eliminar diagnóstico CIE-10');
    const res = await authFetch(`${BASE_URL}/diagnosticos/${id}`, {
      method: 'DELETE'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al eliminar diagnóstico CIE-10');
    return data;
  },

  // --- ALMACENAMIENTO SEGURO DE ARCHIVOS ---
  async uploadFile(
    file: File,
    categoria: 'clinica_logo' | 'paciente_foto' | 'radiografia' | 'consentimiento' | 'nota' | 'general',
    patientId?: number
  ): Promise<ClinicalUploadResponse> {
    if (isReadOnlyDemo) blockDemoMutation('Subir archivos');
    const dataUrl = await readFileAsDataUrl(file);
    if (isLocalDemo) {
      return {
        id: Date.now(),
        stored_name: file.name,
        original_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        sha256: `demo-local-${Date.now()}`,
        categoria,
        url: dataUrl
      };
    }
    const res = await authFetch(`${BASE_URL}/uploads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        dataBase64: dataUrl,
        categoria,
        patientId
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al subir archivo');
    return data;
  },

  // --- LICENCIAS & PASARELA DE PAGO ---
  async getLicenciaStatus(): Promise<LicenciaStatus> {
    if (isDemoHost) return mockStorage.getLicencia();
    const res = await authFetch(`${BASE_URL}/licencia/status`);
    if (!res.ok) throw new Error('Error al verificar estado de la licencia');
    return await res.json();
  },

  async activateLicencia(token: string): Promise<{ success: boolean; message: string; licencia: LicenciaStatus }> {
    const res = await authFetch(`${BASE_URL}/licencia/activar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al activar clave de licencia');
    return data;
  },

  async activateDemoLicencia(titular?: string, email?: string): Promise<{ success: boolean; message: string; licencia: LicenciaStatus }> {
    const res = await authFetch(`${BASE_URL}/licencia/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titular, email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al activar demo');
    return data;
  },

  async checkoutLicencia(payload: {
    plan: 'MENSUAL' | 'SEMESTRAL' | 'ANUAL' | 'PRUEBA_REAL';
    titular: string;
    email: string;
    pasarela?: string;
    autoRenovar?: boolean;
  }): Promise<{
    success: boolean;
    mode?: 'live' | 'sandbox';
    checkoutUrl?: string;
    message: string;
    transactionId: string;
    licencia?: LicenciaStatus;
    monto: number;
  }> {
    if (isReadOnlyDemo) blockDemoMutation('Procesar pago de licencia');
    if (isLocalDemo) {
      return {
        success: true,
        mode: 'sandbox',
        message: 'Simulación local de renovación procesada en navegador.',
        transactionId: `DEMO-TX-${Date.now()}`,
        licencia: mockStorage.updateLicencia({ tipo: payload.plan, titular: payload.titular, email: payload.email }),
        monto: payload.plan === 'MENSUAL' ? 1500 : payload.plan === 'SEMESTRAL' ? 7650 : 13500
      };
    }
    const res = await authFetch(`${BASE_URL}/licencia/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al procesar pago');
    return data;
  },

  async simulateLicenseState(modo: 'activa' | 'vencida' | 'sin_licencia'): Promise<{ success: boolean; status: LicenciaStatus }> {
    const res = await authFetch(`${BASE_URL}/licencia/simular-estado`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modo }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al cambiar simulación');
    return data;
  },

  async generateLicenseKey(payload: {
    titular: string;
    email: string;
    tipo: string;
    dias: number;
    sucursales_max: number;
  }): Promise<{ success: boolean; token: string; titular: string; tipo: string; fecha_expiracion: string; dias_duracion: number }> {
    const res = await authFetch(`${BASE_URL}/licencia/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al generar licencia');
    return data;
  },

  async checkUpdates(channel?: 'estable' | 'pruebas'): Promise<SoftwareUpdateInfo> {
    if (isDemoHost) {
      const lic = mockStorage.getLicencia();
      const ver = APP_VERSION || lic.version_instalada || '2.5.8';
      const selectedChannel = channel || 'estable';
      let latestVersion = ver;
      let releaseDate = new Date().toISOString().split('T')[0];
      let changelog = [
        'Personalización de mensajes WhatsApp con variables dinámicas y vista previa en vivo.',
        'Catálogo oficial CIE-10 odontológico y pestaña Diagnóstico bajo NOM-004/013/024.',
        'Anexos clínicos en Notas de Evolución ampliados hasta 50 MB y diseño 100% responsivo.',
      ];

      if (isLocalDemo && selectedChannel === 'pruebas') {
        try {
          const r = await fetch('/updates/pruebas/manifest.json', { cache: 'no-store' });
          if (r.ok) {
            const manifest = await r.json();
            if (manifest?.version) latestVersion = String(manifest.version);
            if (manifest?.releaseDate) releaseDate = String(manifest.releaseDate);
            if (Array.isArray(manifest?.changelog) && manifest.changelog.length > 0) {
              changelog = manifest.changelog;
            }
          }
        } catch {
          // Fallback local si el feed de pruebas no responde
        }
      }

      return {
        currentVersion: ver,
        latestVersion,
        updateAvailable: false,
        channel: selectedChannel,
        remoteReachable: true,
        releaseDate,
        eligible: true,
        licenseStatus: {
          valid: lic.valid,
          expired: lic.expired,
          daysRemaining: lic.daysRemaining,
          tipo: lic.tipo
        },
        changelog,
        message: 'Demo interactiva al día con la última compilación activa.'
      };
    }
    const qs = channel ? `?channel=${encodeURIComponent(channel)}` : '';
    const res = await authFetch(`${BASE_URL}/licencia/updates/check${qs}`);
    if (!res.ok) throw new Error('Error al verificar actualizaciones');
    return res.json();
  },

  async applyRemoteUpdate(channel: 'estable' | 'pruebas'): Promise<{ success: boolean; version: string; appliedFiles: number; backup: string; willRestart?: boolean; message: string }> {
    const res = await authFetch(`${BASE_URL}/licencia/updates/apply-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'No se pudo descargar ni aplicar la actualización');
    return data;
  },

  async applyUpdateBundle(bundle: any): Promise<{ success: boolean; version: string; appliedFiles: number; backup: string; willRestart?: boolean; message: string }> {
    const res = await authFetch(`${BASE_URL}/licencia/updates/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'No se pudo aplicar la actualización');
    return data;
  },

  async exportFullData(): Promise<void> {
    if (isReadOnlyDemo) blockDemoMutation('Exportar base de datos clínica');
    if (isLocalDemo) {
      const dump = {
        exportedAt: new Date().toISOString(),
        clinica: mockStorage.getConfig(),
        locations: mockStorage.getLocations(),
        patients: mockStorage.getPatients(),
        consultas: mockStorage.getConsultas(),
        tratamientos: mockStorage.getTratamientos(),
        productos: mockStorage.getProductos(),
        recetas: mockStorage.getRecetas()
      };
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, `konenekoh_demo_local_${new Date().toISOString().split('T')[0]}.json`);
      return;
    }
    const filename = `konenekoh_respaldo_clinico_${new Date().toISOString().split('T')[0]}.json`;
    await downloadProtectedFile(`${BASE_URL}/licencia/export`, filename, 'Error al generar respaldo clínico');
  },

  // --- MÉDICOS & ESPECIALISTAS ---
  async getDoctors(locationId?: string | number): Promise<Doctor[]> {
    if (isDemoHost) return mockStorage.getDoctors(locationId);
    const url = locationId && locationId !== 'all'
      ? `${BASE_URL}/doctors?location_id=${locationId}`
      : `${BASE_URL}/doctors`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al cargar catálogo de médicos');
    return await res.json();
  },

  async createDoctor(doc: Partial<Doctor> & { username?: string; password?: string }): Promise<Doctor> {
    if (isLocalDemo) return mockStorage.createDoctor(doc);
    if (isReadOnlyDemo) blockDemoMutation('Registrar médico');
    const res = await authFetch(`${BASE_URL}/doctors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(doc),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Error al registrar médico');
    return data;
  },

  async updateDoctor(id: number, doc: Partial<Doctor>): Promise<void> {
    if (isLocalDemo) {
      mockStorage.updateDoctor(id, doc);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Actualizar médico');
    const res = await authFetch(`${BASE_URL}/doctors/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(doc),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || data.error || 'Error al actualizar médico');
    }
  },

  async toggleDoctorStatus(id: number, activo: number): Promise<{ success: boolean; activo: number }> {
    if (isLocalDemo) {
      mockStorage.updateDoctor(id, { activo });
      return { success: true, activo };
    }
    if (isReadOnlyDemo) blockDemoMutation('Cambiar estado de médico');
    const res = await authFetch(`${BASE_URL}/doctors/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activo }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Error al cambiar estatus del médico');
    return data;
  },

  async updateDoctorMembrete(id: number, membrete: Partial<Doctor>): Promise<Doctor> {
    if (isLocalDemo) return mockStorage.updateDoctor(id, membrete);
    if (isReadOnlyDemo) blockDemoMutation('Guardar membrete');
    const res = await authFetch(`${BASE_URL}/doctors/${id}/membrete`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(membrete),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al guardar membrete del médico');
    return data;
  },

  async deleteDoctor(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deleteDoctor(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Eliminar médico');
    const res = await authFetch(`${BASE_URL}/doctors/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error al eliminar médico');
  },

  async checkDisponibilidadConsultorio(params: {
    fecha: string;
    hora_inicio: string;
    hora_fin: string;
    doctor?: string;
    sillon?: string;
    location_id?: number | string;
    exclude_id?: number;
  }): Promise<DisponibilidadResult> {
    const qs = new URLSearchParams();
    qs.append('fecha', params.fecha);
    qs.append('hora_inicio', params.hora_inicio);
    qs.append('hora_fin', params.hora_fin);
    if (params.doctor) qs.append('doctor', params.doctor);
    if (params.sillon) qs.append('sillon', params.sillon);
    if (params.location_id && params.location_id !== 'all') qs.append('location_id', String(params.location_id));
    if (params.exclude_id) qs.append('exclude_id', String(params.exclude_id));

    if (isDemoHost) return { disponible: true };
    const res = await authFetch(`${BASE_URL}/doctors/disponibilidad?${qs.toString()}`);
    if (!res.ok) return { disponible: true };
    return await res.json();
  },

  // --- USUARIOS & ROLES & AUTENTICACIÓN ---
  async login(username: string, password: string): Promise<UserAccount> {
    if (isDemoHost) {
      const cleanUser = username.trim().toLowerCase();
      let demoUser: UserAccount | null = null;

      if (password === 'Ab123456') {
        if (cleanUser === 'raguilar' || cleanUser === 'admin') {
          demoUser = {
            id: 1, username: 'raguilar', nombre: 'Dr. Roberto Aguilar', email: 'raguilar@konenekoh.com',
            rol: 'admin', doctor_id: 1, location_id: 1, activo: 1,
            avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'
          };
        } else if (cleanUser === 'recepcion' || cleanUser === 'asistente') {
          demoUser = {
            id: 2, username: 'recepcion', nombre: 'Mariana Solís', email: 'recepcion@konenekoh.com',
            rol: 'recepcion', doctor_id: null, location_id: 1, activo: 1,
            avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=200'
          };
        } else if (cleanUser === 'dra.rebeca') {
          demoUser = {
            id: 3, username: 'dra.rebeca', nombre: 'Dra. Rebeca Aguilar', email: 'rebeca.aguilar@konenekoh.com',
            rol: 'medico', doctor_id: 1, location_id: 1, activo: 1,
            avatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=200'
          };
        } else if (cleanUser === 'dr.carlos') {
          demoUser = {
            id: 4, username: 'dr.carlos', nombre: 'Dr. Carlos Ramos', email: 'carlos.ramos@konenekoh.com',
            rol: 'medico', doctor_id: 2, location_id: 2, activo: 1,
            avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&q=80&w=200'
          };
        }
      }

      if (!demoUser) {
        throw new Error('Credenciales inválidas. Verifica tu usuario y contraseña.');
      }

      setAuthToken('KK_DEMO_TOKEN');
      try {
        localStorage.setItem(SESSION_USER_STORAGE_KEY, JSON.stringify(demoUser));
      } catch {
        // ignore storage errors
      }
      return demoUser;
    }

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
    } catch {
      throw new Error('No se pudo conectar al servidor de autenticación.');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Credenciales inválidas o usuario bloqueado.');
    }
    if (data.token) {
      setAuthToken(data.token);
    }
    try {
      localStorage.setItem(SESSION_USER_STORAGE_KEY, JSON.stringify(data.user));
    } catch {
      // ignore storage errors
    }
    return data.user;
  },

  async verifySession(): Promise<UserAccount | null> {
    if (isDemoHost) {
      try {
        const saved = localStorage.getItem(SESSION_USER_STORAGE_KEY);
        return saved ? JSON.parse(saved) : null;
      } catch {
        return null;
      }
    }
    const token = getAuthToken();
    if (!token) return null;
    try {
      const res = await authFetch(`${BASE_URL}/auth/me`);
      if (!res.ok) return null;
      const data = await res.json();
      if (data.user) {
        try {
          localStorage.setItem(SESSION_USER_STORAGE_KEY, JSON.stringify(data.user));
        } catch {
          // ignore
        }
        return data.user;
      }
      return null;
    } catch {
      return null;
    }
  },

  logout(): void {
    clearAuthSession();
  },

  async getUsuarios(): Promise<UserAccount[]> {
    if (isDemoHost) return mockStorage.getUsuarios();
    const res = await authFetch(`${BASE_URL}/usuarios`);
    if (!res.ok) throw new Error('Error al cargar usuarios');
    return await res.json();
  },

  async createUsuario(userData: Partial<UserAccount> & { password?: string }): Promise<UserAccount> {
    if (isLocalDemo) return mockStorage.createUsuario(userData);
    if (isReadOnlyDemo) blockDemoMutation('Crear usuario');
    const res = await authFetch(`${BASE_URL}/usuarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al crear usuario');
    }
    return await res.json();
  },

  async updateUsuario(id: number, userData: Partial<UserAccount> & { password?: string }): Promise<UserAccount> {
    if (isLocalDemo) return mockStorage.updateUsuario(id, userData);
    if (isReadOnlyDemo) blockDemoMutation('Actualizar usuario');
    const res = await authFetch(`${BASE_URL}/usuarios/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al actualizar usuario');
    }
    return await res.json();
  },

  async deleteUsuario(id: number): Promise<void> {
    if (isLocalDemo) {
      mockStorage.deleteUsuario(id);
      return;
    }
    if (isReadOnlyDemo) blockDemoMutation('Desactivar usuario');
    const res = await authFetch(`${BASE_URL}/usuarios/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al desactivar usuario');
    }
  },

  // --- CUMPLIMIENTO NOM-024: AUDITORÍA INMUTABLE & RESPALDOS SQLITE ---
  async getAuditLogs(filters?: { accion?: string; recurso?: string; username?: string; patient_id?: string; limit?: number }): Promise<{
    logs: AuditLogEntry[];
    integrity: AuditIntegrityStatus;
  }> {
    if (isDemoHost) {
      return {
        logs: [],
        integrity: { valid: true, totalEntries: 0, brokenAtId: null, lastHash: 'GENESIS' }
      };
    }
    const qs = new URLSearchParams();
    if (filters?.accion) qs.set('accion', filters.accion);
    if (filters?.recurso) qs.set('recurso', filters.recurso);
    if (filters?.username) qs.set('username', filters.username);
    if (filters?.patient_id) qs.set('patient_id', filters.patient_id);
    if (filters?.limit) qs.set('limit', String(filters.limit));

    const res = await authFetch(`${BASE_URL}/admin/audit-logs?${qs.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al consultar bitácora de auditoría');
    return data;
  },

  async getBackups(): Promise<{
    backups: BackupEntry[];
    schedule: { intervalHours: number; retentionCount: number };
    migrations: SchemaMigrationEntry[];
  }> {
    if (isDemoHost) {
      return {
        backups: [],
        schedule: { intervalHours: 24, retentionCount: 14 },
        migrations: []
      };
    }
    const res = await authFetch(`${BASE_URL}/admin/backups`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al consultar respaldos');
    return data;
  },

  async runBackup(): Promise<{ success: boolean; backup: BackupEntry }> {
    const res = await authFetch(`${BASE_URL}/admin/backups/run`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al ejecutar respaldo de base de datos');
    return data;
  },

  async downloadBackup(filename: string): Promise<void> {
    if (isDemoHost) blockDemoMutation('Descargar respaldos');
    await downloadProtectedFile(
      `${BASE_URL}/admin/backups/${encodeURIComponent(filename)}/download`,
      filename,
      'No se pudo descargar el respaldo seleccionado'
    );
  }
};
