import type { ConceptoLiquidacion, ConceptoPago, GrupoLiquidacion } from '@/core/nomina-engine'
import { NOMBRES_CONCEPTO } from '@/modules/nomina/etiquetas'
import type { EstadoLiquidacion, TipoLiquidacion } from './schema'

export const NOMBRES_TIPO: Record<TipoLiquidacion, string> = {
  anual: 'Anual',
  parcial: 'Parcial',
  final_retiro: 'Final por retiro',
}

export const DESCRIPCION_TIPO: Record<TipoLiquidacion, string> = {
  anual: 'Cierre del año: cesantías, intereses, prima y vacaciones.',
  parcial: '¿Cuánto se le debe hasta una fecha? Útil para simular.',
  final_retiro: 'Al retirarse: prestaciones y salario pendiente hasta la fecha de retiro.',
}

export const ESTADOS: Record<EstadoLiquidacion, { texto: string; color: string; icono: string }> = {
  simulacion: { texto: 'Simulación', color: 'info', icono: 'mdi-flask-outline' },
  oficial: { texto: 'Oficial', color: 'success', icono: 'mdi-check-decagram-outline' },
  reemplazada: { texto: 'Reemplazada', color: 'grey', icono: 'mdi-history' },
}

export const NOMBRES_GRUPO: Record<GrupoLiquidacion, string> = {
  salario: 'Salario pendiente',
  auxilio_transporte: 'Auxilio de transporte',
  seguridad_social: 'Seguridad social',
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses de cesantías',
  prima: 'Prima',
  vacaciones: 'Vacaciones',
}

export const NOMBRES_PAGO: Record<ConceptoPago, string> = {
  prima: 'Prima de servicios',
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses de cesantías',
  vacaciones: 'Vacaciones (en dinero)',
}

export function nombreConcepto(c: ConceptoLiquidacion): string {
  return c === 'vacaciones_compensadas' ? 'Vacaciones' : NOMBRES_CONCEPTO[c]
}

/** Conceptos que son prestaciones sociales (para agrupar el resumen). */
export const CONCEPTOS_PRESTACION: ConceptoLiquidacion[] = ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones_compensadas']
