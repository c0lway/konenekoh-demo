import { Patient } from '../types';
import { resolveProtectedMediaUrl } from '../services/api';

const LEGACY_GENERIC_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200';

const FEMALE_DEFAULT_AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="bgF" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fce7f3"/>
        <stop offset="100%" stop-color="#fbcfe8"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#bgF)"/>
    <path d="M28 74c0-24 14-44 32-44s32 20 32 44v14H28V74z" fill="#7c2d12"/>
    <circle cx="60" cy="52" r="20" fill="#fed7aa"/>
    <path d="M40 48c4-14 36-14 40 0-6-8-14-10-20-10s-14 2-20 10z" fill="#7c2d12"/>
    <path d="M24 118c4-22 18-32 36-32s32 10 36 32H24z" fill="#ec4899"/>
    <circle cx="52" cy="52" r="2.2" fill="#334155"/>
    <circle cx="68" cy="52" r="2.2" fill="#334155"/>
    <path d="M54 61c3.5 3 8.5 3 12 0" fill="none" stroke="#be185d" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`
)}`;

const MALE_DEFAULT_AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="bgM" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#e0f2fe"/>
        <stop offset="100%" stop-color="#bae6fd"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#bgM)"/>
    <circle cx="60" cy="52" r="20" fill="#fed7aa"/>
    <path d="M40 47c1-15 11-21 20-21s19 6 20 21c-5-6-12-8-20-8s-15 2-20 8z" fill="#1e293b"/>
    <path d="M24 118c4-22 18-32 36-32s32 10 36 32H24z" fill="#0284c7"/>
    <circle cx="52" cy="52" r="2.2" fill="#334155"/>
    <circle cx="68" cy="52" r="2.2" fill="#334155"/>
    <path d="M54 61c3.5 2.5 8.5 2.5 12 0" fill="none" stroke="#9a3412" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`
)}`;

const NEUTRAL_DEFAULT_AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="60" fill="#e2e8f0"/>
    <circle cx="60" cy="46" r="18" fill="#94a3b8"/>
    <path d="M26 116c5-20 18-30 34-30s29 10 34 30H26z" fill="#64748b"/>
  </svg>`
)}`;

/**
 * Devuelve la URL de avatar del paciente. Si no tiene foto personalizada (o conserva el avatar genérico legacy),
 * selecciona automáticamente una imagen predeterminada acorde a su género.
 */
export function getPatientAvatarUrl(patient?: Pick<Patient, 'foto' | 'genero'> | null): string {
  const customUrl = resolveProtectedMediaUrl(patient?.foto);
  if (customUrl && patient?.foto !== LEGACY_GENERIC_AVATAR) {
    return customUrl;
  }
  if (patient?.genero === 'Femenino') return FEMALE_DEFAULT_AVATAR;
  if (patient?.genero === 'Masculino') return MALE_DEFAULT_AVATAR;
  return customUrl || NEUTRAL_DEFAULT_AVATAR;
}
