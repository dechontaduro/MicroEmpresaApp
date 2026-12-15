/**
 * Tipos del motor de nómina. El motor es TypeScript puro: no depende de Vue
 * ni de la base de datos, así se prueba con casos calculados a mano.
 * Valores en pesos enteros; porcentajes en puntos porcentuales (8.5 = 8,5 %).
 */

export type ClaseArl = 'I' | 'II' | 'III' | 'IV' | 'V'

/** Parámetros legales del año (mismo formato que la tabla `parametros_anuales`). */
export interface ParametrosNomina {
  anio: number
  smmlv: number
  auxilioTransporte: number
  topeAuxilioSmmlv: number
  saludEmpleado: number
  saludEmpleador: number
  pensionEmpleado: number
  pensionEmpleador: number
  caja: number
  icbf: number
  sena: number
  aplicaExoneracion114: boolean
  incapacidadGeneral: number
  tarifasArl: Record<ClaseArl, number>
  fondoSolidaridad: { desdeSmmlv: number; hastaSmmlv: number | null; porcentaje: number }[]
}

export interface SalarioNomina {
  vigenteDesde: string
  tipoSalario: 'mensual' | 'diario'
  valor: number
}

export interface ContratoNomina {
  id: number
  fechaIngreso: string
  fechaRetiro: string | null
  jornada: 'completa' | 'medio_tiempo' | 'por_dias'
  diasSemana: number | null
  modalidadCotizacion: 'mensual' | 'por_semanas'
  /** false = régimen subsidiado: no se cotiza salud. */
  aportaSalud: boolean
  claseRiesgoArl: ClaseArl
  salarios: SalarioNomina[]
}

export const TIPOS_NOVEDAD = [
  'incapacidad_general',
  'incapacidad_laboral',
  'licencia_maternidad',
  'licencia_paternidad',
  'licencia_remunerada',
  'licencia_no_remunerada',
  'vacaciones_disfrutadas',
] as const
export type TipoNovedad = (typeof TIPOS_NOVEDAD)[number]

export interface NovedadNomina {
  tipo: TipoNovedad
  /** Fechas calendario, ambas incluidas. Pueden salirse del mes: se recortan. */
  fechaInicio: string
  fechaFin: string
  /**
   * Solo incapacidades: días que ya llevaba la incapacidad antes de `fechaInicio`
   * (prórrogas). Define quién paga y con qué porcentaje.
   */
  diasPrevios?: number
}

export interface EntradaNomina {
  anio: number
  /** 1 a 12. */
  mes: number
  contrato: ContratoNomina
  parametros: ParametrosNomina
  novedades?: NovedadNomina[]
  /** Obligatorio para la jornada por días: días trabajados en el mes. */
  diasLaborados?: number
}

export type TipoLinea = 'devengo' | 'deduccion' | 'aporte_empleador' | 'provision'

/** Quién asume el valor (las incapacidades se pagan al empleado y se recobran). */
export type Pagador = 'empleador' | 'eps' | 'arl'

export type Concepto =
  | 'salario'
  | 'vacaciones'
  | 'licencia_remunerada'
  | 'incapacidad_general_empleador'
  | 'incapacidad_general_eps'
  | 'incapacidad_laboral'
  | 'licencia_maternidad'
  | 'licencia_paternidad'
  | 'auxilio_transporte'
  | 'salud_empleado'
  | 'pension_empleado'
  | 'fondo_solidaridad'
  | 'salud_empleador'
  | 'pension_empleador'
  | 'arl'
  | 'caja'
  | 'icbf'
  | 'sena'
  | 'cesantias'
  | 'intereses_cesantias'
  | 'prima'
  | 'vacaciones_provision'

export interface LineaNomina {
  concepto: Concepto
  tipo: TipoLinea
  valor: number
  dias?: number
  base?: number
  porcentaje?: number
  pagador?: Pagador
  /** Cómo se calculó, para poder verificarlo a mano. */
  explicacion: string
}

export interface DiasNomina {
  /** Días del contrato dentro del mes (mes comercial de 30). */
  periodo: number
  /** Días trabajados (o la cifra informada, en la jornada por días). */
  laborados: number
  vacaciones: number
  licenciaRemunerada: number
  incapacidad: number
  licenciaMaternidadPaternidad: number
  licenciaNoRemunerada: number
}

export interface IbcNomina {
  saludPension: number
  /** Parte del IBC de pensión que corresponde a licencias no remuneradas. */
  pensionLicenciaNoRemunerada: number
  arl: number
  parafiscales: number
}

export interface TotalesNomina {
  devengado: number
  deducciones: number
  neto: number
  aportesEmpleador: number
  provisiones: number
  /** Devengado + aportes del empleador + provisiones. */
  costoTotal: number
}

export interface ResultadoNomina {
  contratoId: number
  anio: number
  mes: number
  desde: string
  hasta: string
  dias: DiasNomina
  ibc: IbcNomina
  /** Exonerado de salud empleador, ICBF y SENA (art. 114-1 E.T.). */
  exonerado: boolean
  lineas: LineaNomina[]
  totales: TotalesNomina
  avisos: string[]
}
