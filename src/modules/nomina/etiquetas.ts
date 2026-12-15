import type { Concepto, Pagador } from '@/core/nomina-engine'

export const NOMBRES_CONCEPTO: Record<Concepto, string> = {
  salario: 'Salario',
  vacaciones: 'Vacaciones disfrutadas',
  licencia_remunerada: 'Licencia remunerada',
  incapacidad_general_empleador: 'Incapacidad a cargo de la empresa',
  incapacidad_general_eps: 'Incapacidad a cargo de la EPS',
  incapacidad_laboral: 'Incapacidad laboral (ARL)',
  licencia_maternidad: 'Licencia de maternidad',
  licencia_paternidad: 'Licencia de paternidad',
  auxilio_transporte: 'Auxilio de transporte',
  salud_empleado: 'Salud',
  pension_empleado: 'Pensión',
  fondo_solidaridad: 'Fondo de solidaridad pensional',
  salud_empleador: 'Salud (empresa)',
  pension_empleador: 'Pensión (empresa)',
  arl: 'ARL',
  caja: 'Caja de compensación',
  icbf: 'ICBF',
  sena: 'SENA',
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses de cesantías',
  prima: 'Prima de servicios',
  vacaciones_provision: 'Vacaciones',
}

export const NOMBRES_PAGADOR: Record<Pagador, string> = {
  empleador: 'Empresa',
  eps: 'Recobrar a la EPS',
  arl: 'Recobrar a la ARL',
}

/** Subsistemas de la planilla PILA: suma de la parte del empleado y la de la empresa. */
export const SUBSISTEMAS_PILA: { titulo: string; conceptos: Concepto[] }[] = [
  { titulo: 'Salud', conceptos: ['salud_empleado', 'salud_empleador'] },
  { titulo: 'Pensión', conceptos: ['pension_empleado', 'pension_empleador'] },
  { titulo: 'Fondo de solidaridad', conceptos: ['fondo_solidaridad'] },
  { titulo: 'ARL', conceptos: ['arl'] },
  { titulo: 'Caja de compensación', conceptos: ['caja'] },
  { titulo: 'ICBF', conceptos: ['icbf'] },
  { titulo: 'SENA', conceptos: ['sena'] },
]
