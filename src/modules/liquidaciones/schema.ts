import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { contratos } from '../contratacion/schema'
import { nominas } from '../nomina/schema'
import type { ConceptoLiquidacion, ConceptoPago, GrupoLiquidacion } from '../../core/nomina-engine/liquidar'

export const TIPOS_LIQUIDACION = ['anual', 'parcial', 'final_retiro'] as const
export type TipoLiquidacion = (typeof TIPOS_LIQUIDACION)[number]

/**
 * - `simulacion`: no afecta nada; se puede borrar.
 * - `oficial`: la vigente del contrato en ese año; registra los pagos.
 * - `reemplazada`: una oficial que se volvió a liquidar (se conserva).
 */
export const ESTADOS_LIQUIDACION = ['simulacion', 'oficial', 'reemplazada'] as const
export type EstadoLiquidacion = (typeof ESTADOS_LIQUIDACION)[number]

export const liquidaciones = sqliteTable(
  'liquidaciones',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    contratoId: integer('contrato_id')
      .notNull()
      .references(() => contratos.id),
    tipo: text('tipo', { enum: TIPOS_LIQUIDACION }).notNull(),
    /** Año de la fecha final: por contrato y año hay una sola oficial vigente. */
    anio: integer('anio').notNull(),
    /** Rango liquidado (ya recortado al contrato). */
    desde: text('desde').notNull(),
    hasta: text('hasta').notNull(),
    /** Desde cuándo se liquidó el salario pendiente, si se incluyó. */
    salarioDesde: text('salario_desde'),
    incluir: text('incluir', { mode: 'json' }).notNull().$type<GrupoLiquidacion[]>(),
    estado: text('estado', { enum: ESTADOS_LIQUIDACION }).notNull(),
    /** Solo oficiales y reemplazadas: 1, 2, 3… por contrato y año. */
    version: integer('version'),
    origen: text('origen', { enum: ['sistema', 'historico'] }).notNull().default('sistema'),
    /** Copia del empleado al momento de liquidar. */
    nombre: text('nombre').notNull(),
    documento: text('documento').notNull(),
    cargo: text('cargo').notNull(),
    dias: integer('dias').notNull(),
    diasVacacionesPendientes: real('dias_vacaciones_pendientes').notNull(),
    devengado: integer('devengado').notNull(),
    deducciones: integer('deducciones').notNull(),
    neto: integer('neto').notNull(),
    aportesEmpleador: integer('aportes_empleador').notNull(),
    avisos: text('avisos', { mode: 'json' }).notNull().$type<string[]>(),
    nota: text('nota'),
    creadaPor: integer('creada_por'),
    creadaEn: text('creada_en').notNull(),
    reemplazadaEn: text('reemplazada_en'),
  },
  (t) => [index('liquidaciones_contrato').on(t.contratoId, t.anio)],
)

export const liquidacionLineas = sqliteTable(
  'liquidacion_lineas',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    liquidacionId: integer('liquidacion_id')
      .notNull()
      .references(() => liquidaciones.id, { onDelete: 'cascade' }),
    orden: integer('orden').notNull(),
    concepto: text('concepto').notNull().$type<ConceptoLiquidacion>(),
    tipo: text('tipo', { enum: ['devengo', 'deduccion', 'aporte_empleador'] }).notNull(),
    valor: integer('valor').notNull(),
    /** Si el usuario cambió el valor a mano, el que había calculado el motor; null si no se editó. */
    valorCalculado: integer('valor_calculado'),
    dias: real('dias'),
    base: integer('base'),
    periodo: text('periodo'),
    desde: text('desde'),
    hasta: text('hasta'),
    descontado: integer('descontado'),
    explicacion: text('explicacion').notNull(),
  },
  (t) => [index('liquidacion_lineas_liquidacion').on(t.liquidacionId)],
)

/**
 * Prestaciones ya pagadas: las registra una liquidación oficial o el usuario
 * a mano (p. ej. la prima de junio). Se descuentan en las liquidaciones.
 */
export const pagosPrestaciones = sqliteTable(
  'pagos_prestaciones',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    contratoId: integer('contrato_id')
      .notNull()
      .references(() => contratos.id),
    concepto: text('concepto').notNull().$type<ConceptoPago>(),
    desde: text('desde').notNull(),
    hasta: text('hasta').notNull(),
    valor: integer('valor').notNull(),
    /** Solo vacaciones: días pagados. */
    dias: real('dias'),
    fechaPago: text('fecha_pago'),
    origen: text('origen', { enum: ['liquidacion', 'manual', 'nomina'] }).notNull(),
    liquidacionId: integer('liquidacion_id').references(() => liquidaciones.id, { onDelete: 'cascade' }),
    /** Prima pagada con la nómina de junio o diciembre: se registra al cerrarla y se quita al reabrirla. */
    nominaId: integer('nomina_id').references(() => nominas.id, { onDelete: 'cascade' }),
    nota: text('nota'),
    creadoEn: text('creado_en').notNull(),
  },
  (t) => [index('pagos_prestaciones_contrato').on(t.contratoId)],
)

export type Liquidacion = typeof liquidaciones.$inferSelect
export type LiquidacionLinea = typeof liquidacionLineas.$inferSelect
export type PagoPrestacionRegistro = typeof pagosPrestaciones.$inferSelect
