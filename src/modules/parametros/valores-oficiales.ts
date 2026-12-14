import type { TarifasArl, TipoPersona, TramoSolidaridad } from './schema'

/** Porcentajes vigentes que no cambian de un año a otro (editables en cada año). */
export const PORCENTAJES_BASE = {
  topeAuxilioSmmlv: 2,
  saludEmpleado: 4,
  saludEmpleador: 8.5,
  pensionEmpleado: 4,
  pensionEmpleador: 12,
  caja: 4,
  icbf: 3,
  sena: 2,
  incapacidadGeneral: 66.67,
} as const

export const TARIFAS_ARL_BASE: TarifasArl = { I: 0.522, II: 1.044, III: 2.436, IV: 4.35, V: 6.96 }

export const FONDO_SOLIDARIDAD_BASE: TramoSolidaridad[] = [
  { desdeSmmlv: 4, hastaSmmlv: 16, porcentaje: 1 },
  { desdeSmmlv: 16, hastaSmmlv: 17, porcentaje: 1.2 },
  { desdeSmmlv: 17, hastaSmmlv: 18, porcentaje: 1.4 },
  { desdeSmmlv: 18, hastaSmmlv: 19, porcentaje: 1.6 },
  { desdeSmmlv: 19, hastaSmmlv: 20, porcentaje: 1.8 },
  { desdeSmmlv: 20, hastaSmmlv: null, porcentaje: 2 },
]

/**
 * Salario mínimo y auxilio de transporte decretados por el Gobierno.
 * Se ofrecen para precargar; el usuario debe verificarlos y puede editarlos.
 * Los años nuevos se ingresan a mano en la pantalla de parámetros.
 */
export const VALORES_OFICIALES: { anio: number; smmlv: number; auxilioTransporte: number }[] = [
  { anio: 2020, smmlv: 877_803, auxilioTransporte: 102_854 },
  { anio: 2021, smmlv: 908_526, auxilioTransporte: 106_454 },
  { anio: 2022, smmlv: 1_000_000, auxilioTransporte: 117_172 },
  { anio: 2023, smmlv: 1_160_000, auxilioTransporte: 140_606 },
  { anio: 2024, smmlv: 1_300_000, auxilioTransporte: 162_000 },
  { anio: 2025, smmlv: 1_423_500, auxilioTransporte: 200_000 },
]

/** Por defecto la persona jurídica aplica la exoneración y la natural no (ambas editables). */
export function exoneracionPorDefecto(tipoPersona: TipoPersona | undefined): boolean {
  return tipoPersona === 'juridica'
}
