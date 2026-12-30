import fs from 'fs';

/**
 * Catálogo oficial CIE-10 Odontológico (SIRES / DGIS México - CIE-ABRIL-2024)
 * Bloque K00 a K14 completo + Z01.2, S02.5, F45.8, B00.2 y B37.0.
 * Incluye restricciones oficiales de sexo (LSEX) y edad (LINF / LSUP).
 */
export const CIE10_ODONTOLOGICO_SEED = JSON.parse(
  fs.readFileSync(new URL('./cie10OdontologicoData.json', import.meta.url), 'utf8')
);

export const VALID_FDI_TEETH = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18',
  '21', '22', '23', '24', '25', '26', '27', '28',
  '31', '32', '33', '34', '35', '36', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48',
  '51', '52', '53', '54', '55',
  '61', '62', '63', '64', '65',
  '71', '72', '73', '74', '75',
  '81', '82', '83', '84', '85',
]);

/**
 * Calcula edad exacta en años y meses a partir de fecha_nacimiento (YYYY-MM-DD).
 */
export function calcularEdadDesdeFecha(fechaNacimiento, refDate = new Date()) {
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
  const totalMonths = Math.max(0, years * 12 + months);
  return { years, totalMonths };
}

/**
 * Normaliza patients.genero ("Masculino" | "Femenino" | "H" | "M") a código NOM-024 ("H" | "M" | null).
 */
export function normalizarSexoPaciente(genero) {
  const g = String(genero || '').trim().toUpperCase();
  if (!g) return null;
  if (g === 'H' || g.startsWith('MASC') || g === 'HOMBRE') return 'H';
  if (g === 'M' || g.startsWith('FEM') || g === 'MUJER') return 'M';
  return null;
}

/**
 * Valida compatibilidad NOM-024 del código CIE-10 seleccionado frente al sexo y edad del paciente.
 */
export function validarCompatibilidadCie10(cie10, paciente) {
  if (!cie10) {
    return { valid: false, errors: ['Código CIE-10 no encontrado en el catálogo.'], warnings: [] };
  }
  const errors = [];
  const warnings = [];

  const sexoReq = String(cie10.sexo_aplicable || 'AMBOS').toUpperCase();
  const sexoPac = normalizarSexoPaciente(paciente?.genero);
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
  const edadCalc = calcularEdadDesdeFecha(paciente?.fecha_nacimiento);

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
