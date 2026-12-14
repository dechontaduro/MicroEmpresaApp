import { CLASES_ARL, type DatosParametrosAnio, type TipoPersona } from './schema'

export interface ResultadoValidacion {
  errores: string[]
  avisos: string[]
}

type DatosParametro = DatosParametrosAnio

const PORCENTAJES: [keyof DatosParametro, string][] = [
  ['saludEmpleado', 'Salud empleado'],
  ['saludEmpleador', 'Salud empleador'],
  ['pensionEmpleado', 'Pensión empleado'],
  ['pensionEmpleador', 'Pensión empleador'],
  ['caja', 'Caja de compensación'],
  ['icbf', 'ICBF'],
  ['sena', 'SENA'],
  ['incapacidadGeneral', 'Incapacidad general'],
]

function esNumero(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Revisa los parámetros de un año. Los errores impiden guardar; los avisos no. */
export function validarParametrosAnio(p: DatosParametro, tipoPersona?: TipoPersona): ResultadoValidacion {
  const errores: string[] = []
  const avisos: string[] = []

  if (!Number.isInteger(p.anio) || p.anio < 2000 || p.anio > 2100) errores.push('El año debe estar entre 2000 y 2100.')
  if (!esNumero(p.smmlv) || !Number.isInteger(p.smmlv) || p.smmlv <= 0)
    errores.push('El salario mínimo debe ser un valor entero en pesos mayor que cero.')
  if (!esNumero(p.auxilioTransporte) || !Number.isInteger(p.auxilioTransporte) || p.auxilioTransporte < 0)
    errores.push('El auxilio de transporte debe ser un valor entero en pesos (0 o más).')
  if (!esNumero(p.topeAuxilioSmmlv) || p.topeAuxilioSmmlv <= 0)
    errores.push('El tope del auxilio de transporte debe ser mayor que cero.')

  for (const [campo, nombre] of PORCENTAJES) {
    const v = p[campo]
    if (!esNumero(v) || v < 0 || v > 100) errores.push(`${nombre}: el porcentaje debe estar entre 0 y 100.`)
  }

  for (const clase of CLASES_ARL) {
    const v = p.tarifasArl?.[clase]
    if (!esNumero(v) || v < 0 || v > 100) errores.push(`ARL clase ${clase}: el porcentaje debe estar entre 0 y 100.`)
  }

  const tramos = p.fondoSolidaridad ?? []
  tramos.forEach((t, i) => {
    const n = i + 1
    if (!esNumero(t.desdeSmmlv) || t.desdeSmmlv < 0) errores.push(`Fondo de solidaridad, tramo ${n}: "desde" no es válido.`)
    if (t.hastaSmmlv !== null && (!esNumero(t.hastaSmmlv) || t.hastaSmmlv <= t.desdeSmmlv))
      errores.push(`Fondo de solidaridad, tramo ${n}: "hasta" debe ser mayor que "desde".`)
    if (!esNumero(t.porcentaje) || t.porcentaje < 0 || t.porcentaje > 100)
      errores.push(`Fondo de solidaridad, tramo ${n}: el porcentaje debe estar entre 0 y 100.`)
    const anterior = tramos[i - 1]
    if (anterior && anterior.hastaSmmlv !== t.desdeSmmlv)
      errores.push(`Fondo de solidaridad, tramo ${n}: debe empezar donde termina el tramo ${i}.`)
    if (t.hastaSmmlv === null && i !== tramos.length - 1)
      errores.push(`Fondo de solidaridad: solo el último tramo puede no tener límite superior.`)
  })

  if (esNumero(p.smmlv) && p.smmlv > 0 && esNumero(p.auxilioTransporte) && p.auxilioTransporte >= p.smmlv)
    avisos.push('El auxilio de transporte es igual o mayor que el salario mínimo. Verifica los valores.')
  if (p.aplicaExoneracion114 && tipoPersona === 'natural')
    avisos.push('Una persona natural solo tiene la exoneración del art. 114-1 si tiene 2 o más empleados.')
  if (!p.aplicaExoneracion114 && tipoPersona === 'juridica')
    avisos.push('Las personas jurídicas normalmente aplican la exoneración del art. 114-1 para empleados con menos de 10 SMMLV.')

  return { errores, avisos }
}
