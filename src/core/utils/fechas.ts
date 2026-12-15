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

/** Suma (o resta, con n negativo) días calendario a una fecha ISO. */
export function sumarDias(fecha: string, n: number): string {
  const { anio, mes, dia } = partesFecha(fecha)
  const d = new Date(Date.UTC(anio, mes - 1, dia + n))
  return d.toISOString().slice(0, 10)
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** "2025-03-01" → "1 mar 2025". */
export function formatearFecha(fecha: string | null | undefined): string {
  if (!fecha) return ''
  const { anio, mes, dia } = partesFecha(fecha)
  return `${dia} ${MESES_CORTOS[mes - 1]} ${anio}`
}

/** Duración calendario entre dos fechas (ambas incluidas), p. ej. "2 años, 3 meses". */
export function describirDuracion(desde: string, hasta: string): string {
  const a = partesFecha(desde)
  const fin = partesFecha(sumarDias(hasta, 1))
  let meses = (fin.anio - a.anio) * 12 + (fin.mes - a.mes)
  if (fin.dia < a.dia) meses--
  const anios = Math.floor(meses / 12)
  meses %= 12
  const partes: string[] = []
  if (anios) partes.push(`${anios} ${anios === 1 ? 'año' : 'años'}`)
  if (meses) partes.push(`${meses} ${meses === 1 ? 'mes' : 'meses'}`)
  if (!partes.length) {
    const dias = Math.round((Date.UTC(fin.anio, fin.mes - 1, fin.dia) - Date.UTC(a.anio, a.mes - 1, a.dia)) / 86_400_000)
    return `${dias} ${dias === 1 ? 'día' : 'días'}`
  }
  return partes.join(', ')
}
