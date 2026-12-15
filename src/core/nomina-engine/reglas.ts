/**
 * Decisiones de cálculo que admiten más de una interpretación. Están reunidas
 * aquí, con su valor por defecto, para validarlas con el contador y cambiarlas
 * sin tocar el resto del motor.
 */
export interface ReglasCalculo {
  /**
   * Pensión durante la licencia no remunerada:
   * - `empleador`: el empleador cotiza su parte (12 %) sobre el último salario; el empleado no.
   * - `total`: se cotiza el 16 %, y el empleado asume su 4 %.
   * - `ninguna`: no se cotiza.
   * Salud, ARL y parafiscales no se cotizan en ningún caso.
   */
  pensionEnLicenciaNoRemunerada: 'empleador' | 'total' | 'ninguna'
  /**
   * El piso de un salario mínimo diario para las incapacidades generales se
   * aplica a la jornada completa. En tiempo parcial no se aplica (se reconoce
   * el porcentaje sobre el salario pactado).
   */
  pisoIncapacidadSoloJornadaCompleta: boolean
  /** Cotización por semanas: la ARL también usa la base por semanas. */
  arlPorSemanas: boolean
  /**
   * Liquidaciones: si el salario cambió en los últimos N meses del período, la
   * base de cesantías y prima es el promedio del período (art. 253 C.S.T.:
   * 3 meses). Si no, el salario vigente al final.
   */
  mesesCambioSalarioPromedio: number
  /** Vacaciones disfrutadas: el sábado cuenta como día hábil (no se descuentan festivos). */
  sabadoHabil: boolean
}

export const REGLAS_POR_DEFECTO: ReglasCalculo = {
  pensionEnLicenciaNoRemunerada: 'empleador',
  pisoIncapacidadSoloJornadaCompleta: true,
  arlPorSemanas: true,
  mesesCambioSalarioPromedio: 3,
  sabadoHabil: true,
}

/** Topes y franjas que fija la ley. */
export const LIMITES = {
  /** Máximo IBC: 25 salarios mínimos. */
  topeIbcSmmlv: 25,
  /** Exoneración 114-1: empleados que devenguen menos de 10 salarios mínimos. */
  topeExoneracionSmmlv: 10,
  /** Incapacidad general: el empleador paga los días 1 y 2; desde el 3, la EPS. */
  diasIncapacidadEmpleador: 2,
  /** Desde el día 91 la incapacidad general se reconoce al 50 %. */
  diasIncapacidadPorcentajePleno: 90,
  porcentajeIncapacidadDesde91: 50,
  /** Más de 180 días: la paga el fondo de pensiones (fuera del alcance del motor). */
  diasIncapacidadMaxEps: 180,
  /** Intereses de cesantías: 12 % anual. */
  interesesCesantias: 12,
  /** Vacaciones: 15 días hábiles por cada 360 días trabajados. */
  diasVacacionesPorAnio: 15,
} as const
