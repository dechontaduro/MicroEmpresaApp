import { partesFecha } from '@/core/utils/fechas'
import type { DatosNovedad, Novedad, TipoNovedad } from './schema'

export const NOMBRES_NOVEDAD: Record<TipoNovedad, string> = {
  incapacidad_general: 'Incapacidad general',
  incapacidad_laboral: 'Incapacidad laboral (ARL)',
  licencia_maternidad: 'Licencia de maternidad',
  licencia_paternidad: 'Licencia de paternidad',
  licencia_remunerada: 'Licencia remunerada',
  licencia_no_remunerada: 'Licencia no remunerada',
  vacaciones_disfrutadas: 'Vacaciones disfrutadas',
}

export const ICONOS_NOVEDAD: Record<TipoNovedad, { icono: string; color: string }> = {
  incapacidad_general: { icono: 'mdi-bandage', color: 'error' },
  incapacidad_laboral: { icono: 'mdi-hard-hat', color: 'error' },
  licencia_maternidad: { icono: 'mdi-baby-carriage', color: 'info' },
  licencia_paternidad: { icono: 'mdi-baby-carriage', color: 'info' },
  licencia_remunerada: { icono: 'mdi-calendar-check', color: 'success' },
  licencia_no_remunerada: { icono: 'mdi-calendar-remove', color: 'warning' },
  vacaciones_disfrutadas: { icono: 'mdi-beach', color: 'primary' },
}

export const esIncapacidad = (t: TipoNovedad) => t === 'incapacidad_general' || t === 'incapacidad_laboral'

function fechaValida(f: string | null | undefined): f is string {
  if (!f) return false
  try {
    partesFecha(f)
    return true
  } catch {
    return false
  }
}

/** Valida una novedad frente a su contrato y las demás novedades del contrato. */
export function validarNovedad(
  n: DatosNovedad,
  contrato: { fechaIngreso: string; fechaRetiro: string | null },
  otras: Pick<Novedad, 'id' | 'tipo' | 'fechaInicio' | 'fechaFin'>[],
  excluirId?: number,
): string[] {
  if (!fechaValida(n.fechaInicio) || !fechaValida(n.fechaFin)) return ['Indica las fechas de inicio y fin.']
  const errores: string[] = []
  if (n.fechaFin < n.fechaInicio) errores.push('La fecha final es anterior a la inicial.')
  if (n.fechaInicio < contrato.fechaIngreso) errores.push('La novedad empieza antes del ingreso del contrato.')
  if (contrato.fechaRetiro && n.fechaFin > contrato.fechaRetiro) errores.push('La novedad termina después del retiro.')
  if (n.diasPrevios != null) {
    if (!esIncapacidad(n.tipo)) errores.push('Los días previos solo aplican a incapacidades.')
    else if (!Number.isInteger(n.diasPrevios) || n.diasPrevios < 0) errores.push('Los días previos deben ser un número entero.')
  }
  const cruce = otras.find((o) => o.id !== excluirId && o.fechaInicio <= n.fechaFin && n.fechaInicio <= o.fechaFin)
  if (cruce) errores.push(`Se cruza con ${NOMBRES_NOVEDAD[cruce.tipo].toLowerCase()} del ${cruce.fechaInicio} al ${cruce.fechaFin}.`)
  return errores
}
