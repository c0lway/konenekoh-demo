import { ClinicaConfig, Doctor, Location } from '../types';

export function buildEffectiveLetterhead(
  baseConfig: ClinicaConfig,
  doctor?: Doctor | null,
  location?: Location | null
): ClinicaConfig {
  if (!doctor && !location) return baseConfig;

  return {
    ...baseConfig,
    nombre_comercial: doctor?.membrete_titulo || baseConfig.nombre_comercial,
    eslogan: doctor?.membrete_eslogan || doctor?.especialidad || baseConfig.eslogan,
    logotipo_url: doctor?.membrete_logo || baseConfig.logotipo_url,
    color_primario: doctor?.membrete_color || location?.color || baseConfig.color_primario,
    responsable_sanitario: doctor?.nombre || baseConfig.responsable_sanitario,
    cedula_profesional: doctor?.cedula || baseConfig.cedula_profesional,
    registro_ssa: doctor?.registro_ssa || baseConfig.registro_ssa,
    direccion: doctor?.membrete_direccion || location?.direccion || baseConfig.direccion,
    telefono: doctor?.telefono || location?.telefono || baseConfig.telefono,
    whatsapp: doctor?.whatsapp || baseConfig.whatsapp,
    email: doctor?.email || baseConfig.email,
    nota_pie_receta: doctor?.membrete_nota_pie || baseConfig.nota_pie_receta,
    nota_pie_presupuesto: doctor?.membrete_nota_pie || baseConfig.nota_pie_presupuesto,
  };
}
