import type { CatalogoCie10, Patient } from '../types';

export interface FdiOption {
  code: string;
  label: string;
  quadrant: string;
  dentition: 'Adulto' | 'Pediátrico';
}

export const FDI_TEETH_OPTIONS: FdiOption[] = [
  // Dentición Permanente (Adulto)
  ...['11', '12', '13', '14', '15', '16', '17', '18'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Sup. Der. Permanente`,
    quadrant: 'Cuadrante 1 (Superior Derecho)',
    dentition: 'Adulto' as const,
  })),
  ...['21', '22', '23', '24', '25', '26', '27', '28'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Sup. Izq. Permanente`,
    quadrant: 'Cuadrante 2 (Superior Izquierdo)',
    dentition: 'Adulto' as const,
  })),
  ...['31', '32', '33', '34', '35', '36', '37', '38'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Inf. Izq. Permanente`,
    quadrant: 'Cuadrante 3 (Inferior Izquierdo)',
    dentition: 'Adulto' as const,
  })),
  ...['41', '42', '43', '44', '45', '46', '47', '48'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Inf. Der. Permanente`,
    quadrant: 'Cuadrante 4 (Inferior Derecho)',
    dentition: 'Adulto' as const,
  })),
  // Dentición Temporal / Decidua (Pediátrica)
  ...['51', '52', '53', '54', '55'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Sup. Der. Temporal`,
    quadrant: 'Cuadrante 5 (Temporal Sup. Der.)',
    dentition: 'Pediátrico' as const,
  })),
  ...['61', '62', '63', '64', '65'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Sup. Izq. Temporal`,
    quadrant: 'Cuadrante 6 (Temporal Sup. Izq.)',
    dentition: 'Pediátrico' as const,
  })),
  ...['71', '72', '73', '74', '75'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Inf. Izq. Temporal`,
    quadrant: 'Cuadrante 7 (Temporal Inf. Izq.)',
    dentition: 'Pediátrico' as const,
  })),
  ...['81', '82', '83', '84', '85'].map((c) => ({
    code: c,
    label: `Pieza ${c} · Inf. Der. Temporal`,
    quadrant: 'Cuadrante 8 (Temporal Inf. Der.)',
    dentition: 'Pediátrico' as const,
  })),
];

export const VALID_FDI_SET = new Set(FDI_TEETH_OPTIONS.map((t) => t.code));

export function normalizeCie10Search(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function calcularEdadPaciente(fechaNacimiento?: string | null, refDate = new Date()): { years: number; totalMonths: number } | null {
  if (!fechaNacimiento) return null;
  const raw = String(fechaNacimiento).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const birth = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(birth.getTime())) return null;

  let years = refDate.getFullYear() - birth.getFullYear();
  let months = refDate.getMonth() - birth.getMonth();
  if (refDate.getDate() < birth.getDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) years = 0;
  return { years, totalMonths: Math.max(0, years * 12 + months) };
}

export function normalizarSexoCie10(genero?: string | null): 'H' | 'M' | null {
  const g = String(genero || '').trim().toUpperCase();
  if (!g) return null;
  if (g === 'H' || g.startsWith('MASC') || g === 'HOMBRE') return 'H';
  if (g === 'M' || g.startsWith('FEM') || g === 'MUJER') return 'M';
  return null;
}

export interface Cie10CompatibilityResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  edadCalculada: number | null;
  sexoNormalizado: 'H' | 'M' | null;
}

export function validarCompatibilidadCie10Frontend(
  cie10: Pick<CatalogoCie10, 'codigo' | 'sexo_aplicable' | 'edad_minima' | 'edad_maxima' | 'edad_minima_meses'> | null | undefined,
  patient: Pick<Patient, 'fecha_nacimiento' | 'genero'> | null | undefined
): Cie10CompatibilityResult {
  if (!cie10) {
    return {
      valid: false,
      errors: ['Código CIE-10 no seleccionado.'],
      warnings: [],
      edadCalculada: null,
      sexoNormalizado: null,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  const sexoReq = String(cie10.sexo_aplicable || 'AMBOS').toUpperCase();
  const sexoPac = normalizarSexoCie10(patient?.genero);
  if (sexoReq === 'H' || sexoReq === 'M') {
    if (!sexoPac) {
      warnings.push('El paciente no tiene sexo registrado en Datos Generales para validar la restricción del código CIE-10.');
    } else if (sexoPac !== sexoReq) {
      const labelReq = sexoReq === 'H' ? 'Masculino (H)' : 'Femenino (M)';
      errors.push(`El código ${cie10.codigo} aplica únicamente para sexo ${labelReq} (NOM-024).`);
    }
  }

  const edadMin = Number(cie10.edad_minima ?? 0);
  const edadMax = Number(cie10.edad_maxima ?? 120);
  const edadMinMeses = Number(cie10.edad_minima_meses ?? 0);
  const minTotalMeses = Math.max(edadMin * 12, edadMinMeses);
  const edadCalc = calcularEdadPaciente(patient?.fecha_nacimiento);

  if (minTotalMeses > 0 || edadMax < 120) {
    if (!edadCalc) {
      warnings.push('El paciente no tiene fecha de nacimiento válida para validar el rango de edad CIE-10.');
    } else {
      if (edadCalc.totalMonths < minTotalMeses) {
        const minTxt = minTotalMeses < 12 ? `${minTotalMeses} meses` : `${edadMin} años`;
        errors.push(`El código ${cie10.codigo} requiere edad mínima de ${minTxt} (edad actual: ${edadCalc.years} años).`);
      }
      if (edadCalc.years > edadMax) {
        errors.push(`El código ${cie10.codigo} aplica hasta los ${edadMax} años de edad (edad actual: ${edadCalc.years} años).`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    edadCalculada: edadCalc?.years ?? null,
    sexoNormalizado: sexoPac,
  };
}
