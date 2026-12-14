/**
 * Fechas como texto ISO `AAAA-MM-DD` (sin hora ni zona horaria) y cálculo de
 * días con año comercial de 360 días, como se liquida la nómina en Colombia.
 */

export interface PartesFecha {
  anio: number
  mes: number
  dia: number
}

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

export function partesFecha(fecha: string): PartesFecha {
  const m = FORMATO_ISO.exec(fecha)
  if (!m) throw new Error(`Fecha inválida: ${fecha}`)
  const partes = { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) }
  if (partes.mes < 1 || partes.mes > 12 || partes.dia < 1 || partes.dia > diasDelMes(partes.anio, partes.mes)) {
    throw new Error(`Fecha inválida: ${fecha}`)
  }
  return partes
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate()
}

export function esUltimoDiaDelMes(fecha: string): boolean {
  const { anio, mes, dia } = partesFecha(fecha)
  return dia === diasDelMes(anio, mes)
}

/**
 * Días entre dos fechas, ambas incluidas, con meses de 30 días.
 * - El día 31 cuenta como 30.
 * - Si la fecha final es el último día de febrero, cuenta como 30 (mes completo).
 * Ej.: 2025-01-01 a 2025-12-31 = 360; 2025-02-01 a 2025-02-28 = 30.
 */
export function dias360(desde: string, hasta: string): number {
  const a = partesFecha(desde)
  const b = partesFecha(hasta)
  if (hasta < desde) throw new Error('La fecha final es anterior a la inicial')
  const diaA = Math.min(a.dia, 30)
  const diaB = b.mes === 2 && esUltimoDiaDelMes(hasta) ? 30 : Math.min(b.dia, 30)
  return (b.anio - a.anio) * 360 + (b.mes - a.mes) * 30 + (diaB - diaA) + 1
}

export function hoyIso(): string {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

export function ahoraIso(): string {
  return new Date().toISOString()
}
