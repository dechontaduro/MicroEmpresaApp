/**
 * Mes comercial de 30 días, día por día. Cada fecha calendario "pesa" una
 * cantidad de días de nómina, de modo que un mes completo siempre suma 30:
 * - Del 1 al 30: 1 día cada uno.
 * - El 31: 0 días (salvo que el contrato empiece ese día: entonces vale 1).
 * - El último día de febrero completa hasta 30 (3 días el 28, 2 el 29).
 * Así, para cualquier tramo de días se pueden sumar sus pesos y el total
 * coincide con `dias360` del período.
 */
import { diasDelMes, partesFecha, sumarDias } from '@/core/utils/fechas'

export function pesoDia(fecha: string, esInicioDelPeriodo: boolean): number {
  const { anio, mes, dia } = partesFecha(fecha)
  if (dia === 31) return esInicioDelPeriodo ? 1 : 0
  if (mes === 2 && dia === diasDelMes(anio, 2)) return 30 - dia + 1
  return 1
}

/** Fechas calendario entre dos fechas, ambas incluidas. */
export function fechasEntre(desde: string, hasta: string): string[] {
  const fechas: string[] = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) fechas.push(f)
  return fechas
}

export function primerDiaMes(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}-01`
}

export function ultimoDiaMes(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(diasDelMes(anio, mes)).padStart(2, '0')}`
}

/** Días calendario de `desde` a `hasta`, ambos incluidos. */
export function diasCalendario(desde: string, hasta: string): number {
  const a = partesFecha(desde)
  const b = partesFecha(hasta)
  return Math.round((Date.UTC(b.anio, b.mes - 1, b.dia) - Date.UTC(a.anio, a.mes - 1, a.dia)) / 86_400_000) + 1
}

/**
 * Semanas que se cotizan por los días laborados del mes (Decreto 2616 de 2013):
 * 1 a 7 días = 1 semana; 8 a 14 = 2; 15 a 21 = 3; más de 21 = 4 (mes completo).
 */
export function semanasCotizacion(diasLaborados: number): number {
  if (diasLaborados <= 0) return 0
  if (diasLaborados <= 7) return 1
  if (diasLaborados <= 14) return 2
  if (diasLaborados <= 21) return 3
  return 4
}
