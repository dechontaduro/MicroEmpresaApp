import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { CLASES_ARL } from '../parametros/schema'
import { empleados } from '../empleados/schema'

export const TIPOS_CONTRATO = ['indefinido', 'fijo', 'obra_labor'] as const
export type TipoContrato = (typeof TIPOS_CONTRATO)[number]

export const JORNADAS = ['completa', 'medio_tiempo', 'por_dias'] as const
export type Jornada = (typeof JORNADAS)[number]

export const PERIODICIDADES = ['mensual', 'quincenal'] as const
export type Periodicidad = (typeof PERIODICIDADES)[number]

/** `por_semanas`: cotización por semanas del Decreto 2616 de 2013 (tiempo parcial). */
export const MODALIDADES_COTIZACION = ['mensual', 'por_semanas'] as const
export type ModalidadCotizacion = (typeof MODALIDADES_COTIZACION)[number]

export const MOTIVOS_RETIRO = [
  'renuncia',
  'terminacion_contrato',
  'despido_justa_causa',
  'despido_sin_justa_causa',
  'mutuo_acuerdo',
  'otro',
] as const
export type MotivoRetiro = (typeof MOTIVOS_RETIRO)[number]

export const TIPOS_SALARIO = ['mensual', 'diario'] as const
export type TipoSalario = (typeof TIPOS_SALARIO)[number]

export const MOTIVOS_SALARIO = ['inicial', 'ajuste_anual', 'ascenso', 'otro'] as const
export type MotivoSalario = (typeof MOTIVOS_SALARIO)[number]

/**
 * Un registro por período laboral. Un reingreso crea un contrato nuevo, así
 * los períodos no se mezclan. `fechaRetiro` null = vigente.
 */
export const contratos = sqliteTable(
  'contratos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    empleadoId: integer('empleado_id')
      .notNull()
      .references(() => empleados.id),
    fechaIngreso: text('fecha_ingreso').notNull(),
    fechaRetiro: text('fecha_retiro'),
    tipoContrato: text('tipo_contrato', { enum: TIPOS_CONTRATO }).notNull(),
    /** Solo para contratos a término fijo: fecha de terminación pactada. */
    fechaFinPactada: text('fecha_fin_pactada'),
    cargo: text('cargo').notNull(),
    jornada: text('jornada', { enum: JORNADAS }).notNull(),
    /** Solo para la jornada `por_dias`. */
    diasSemana: integer('dias_semana'),
    periodicidadPago: text('periodicidad_pago', { enum: PERIODICIDADES }).notNull(),
    modalidadCotizacion: text('modalidad_cotizacion', { enum: MODALIDADES_COTIZACION }).notNull(),
    /** false = régimen subsidiado: no se paga salud. */
    aportaSalud: integer('aporta_salud', { mode: 'boolean' }).notNull(),
    claseRiesgoArl: text('clase_riesgo_arl', { enum: CLASES_ARL }).notNull(),
    eps: text('eps'),
    afp: text('afp'),
    fondoCesantias: text('fondo_cesantias'),
    caja: text('caja'),
    motivoRetiro: text('motivo_retiro', { enum: MOTIVOS_RETIRO }),
    observaciones: text('observaciones'),
    creadoEn: text('creado_en').notNull(),
    actualizadoEn: text('actualizado_en').notNull(),
  },
  (t) => [index('contratos_empleado').on(t.empleadoId, t.fechaIngreso)],
)

/** El salario vigente en una fecha es el registro más reciente con `vigenteDesde <= fecha`. */
export const salariosContrato = sqliteTable(
  'salarios_contrato',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    contratoId: integer('contrato_id')
      .notNull()
      .references(() => contratos.id, { onDelete: 'cascade' }),
    vigenteDesde: text('vigente_desde').notNull(),
    tipoSalario: text('tipo_salario', { enum: TIPOS_SALARIO }).notNull(),
    /** Pesos enteros: mensual o por día según `tipoSalario`. */
    valor: integer('valor').notNull(),
    motivo: text('motivo', { enum: MOTIVOS_SALARIO }).notNull(),
    nota: text('nota'),
    creadoEn: text('creado_en').notNull(),
  },
  (t) => [uniqueIndex('salarios_contrato_fecha').on(t.contratoId, t.vigenteDesde)],
)

export type Contrato = typeof contratos.$inferSelect
export type SalarioContrato = typeof salariosContrato.$inferSelect

/** Condiciones del contrato que se capturan en el formulario (sin fechas de retiro). */
export type CondicionesContrato = Pick<
  Contrato,
  | 'fechaIngreso'
  | 'tipoContrato'
  | 'fechaFinPactada'
  | 'cargo'
  | 'jornada'
  | 'diasSemana'
  | 'periodicidadPago'
  | 'modalidadCotizacion'
  | 'aportaSalud'
  | 'claseRiesgoArl'
  | 'eps'
  | 'afp'
  | 'fondoCesantias'
  | 'caja'
  | 'observaciones'
>

export interface DatosSalario {
  vigenteDesde: string
  tipoSalario: TipoSalario
  valor: number
  motivo: MotivoSalario
  nota?: string | null
}
