import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { contratos } from '../contratacion/schema'
import type { Concepto, DiasNomina, IbcNomina, Pagador, TipoLinea } from '../../core/nomina-engine/tipos'

export const ESTADOS_NOMINA = ['borrador', 'cerrada'] as const
export type EstadoNomina = (typeof ESTADOS_NOMINA)[number]

/** `historico`: meses de años anteriores cargados a mano. */
export const ORIGENES_NOMINA = ['sistema', 'historico'] as const

/** Nómina de un mes. Solo puede haber una por mes. */
export const nominas = sqliteTable(
  'nominas',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    anio: integer('anio').notNull(),
    mes: integer('mes').notNull(),
    estado: text('estado', { enum: ESTADOS_NOMINA }).notNull(),
    origen: text('origen', { enum: ORIGENES_NOMINA }).notNull().default('sistema'),
    fechaCierre: text('fecha_cierre'),
    cerradaPor: integer('cerrada_por'),
    /** Última vez que se calculó con el motor. */
    calculadaEn: text('calculada_en').notNull(),
    /**
     * Fechas de pago que se imprimen en los recibos. Se proponen al generar
     * (el 15 y el último día del mes) y se pueden cambiar.
     * La segunda es también la fecha del pago mensual.
     */
    fechaPagoPrimera: text('fecha_pago_primera'),
    fechaPagoSegunda: text('fecha_pago_segunda'),
    /** La primera quincena ya se pagó: su valor no cambia al recalcular. */
    primeraPagada: integer('primera_pagada', { mode: 'boolean' }).notNull().default(false),
    /** Junio y diciembre: la prima de servicios del semestre se paga con esta nómina (en la segunda quincena). */
    incluyePrima: integer('incluye_prima', { mode: 'boolean' }).notNull().default(false),
    creadoEn: text('creado_en').notNull(),
    actualizadoEn: text('actualizado_en').notNull(),
  },
  (t) => [uniqueIndex('nominas_mes').on(t.anio, t.mes)],
)

/**
 * Resultado de un contrato dentro de la nómina. Se guarda el cálculo
 * completo para que una nómina cerrada no cambie aunque cambien los datos.
 */
export const nominaEmpleados = sqliteTable(
  'nomina_empleados',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    nominaId: integer('nomina_id')
      .notNull()
      .references(() => nominas.id, { onDelete: 'cascade' }),
    contratoId: integer('contrato_id')
      .notNull()
      .references(() => contratos.id),
    /** Copia del nombre y documento al momento del cálculo. */
    nombre: text('nombre').notNull(),
    documento: text('documento').notNull(),
    cargo: text('cargo').notNull(),
    periodicidadPago: text('periodicidad_pago', { enum: ['mensual', 'quincenal'] }).notNull(),
    /** Solo jornada por días: lo que digitó el usuario. */
    diasLaborados: integer('dias_laborados'),
    desde: text('desde'),
    hasta: text('hasta'),
    dias: text('dias', { mode: 'json' }).$type<DiasNomina>(),
    ibc: text('ibc', { mode: 'json' }).$type<IbcNomina>(),
    exonerado: integer('exonerado', { mode: 'boolean' }).notNull().default(false),
    devengado: integer('devengado').notNull().default(0),
    deducciones: integer('deducciones').notNull().default(0),
    neto: integer('neto').notNull().default(0),
    aportesEmpleador: integer('aportes_empleador').notNull().default(0),
    provisiones: integer('provisiones').notNull().default(0),
    /** Pago de la primera quincena (0 si se paga mensual); la segunda es neto − esta. */
    pagoPrimeraQuincena: integer('pago_primera_quincena').notNull().default(0),
    /** Parte del pago de la primera quincena que es auxilio de transporte (el resto es salario). */
    auxilioPrimeraQuincena: integer('auxilio_primera_quincena').notNull().default(0),
    avisos: text('avisos', { mode: 'json' }).$type<string[]>().notNull(),
    /** Si el cálculo falló (p. ej. faltan los días trabajados), el motivo. */
    error: text('error'),
  },
  (t) => [uniqueIndex('nomina_empleados_contrato').on(t.nominaId, t.contratoId)],
)

export const nominaLineas = sqliteTable(
  'nomina_lineas',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    nominaEmpleadoId: integer('nomina_empleado_id')
      .notNull()
      .references(() => nominaEmpleados.id, { onDelete: 'cascade' }),
    orden: integer('orden').notNull(),
    concepto: text('concepto').$type<Concepto>().notNull(),
    tipo: text('tipo').$type<TipoLinea>().notNull(),
    valor: integer('valor').notNull(),
    /** Si el usuario cambió el valor a mano, el que había calculado el motor; null si no se editó. */
    valorCalculado: integer('valor_calculado'),
    dias: real('dias'),
    base: real('base'),
    porcentaje: real('porcentaje'),
    pagador: text('pagador').$type<Pagador>(),
    explicacion: text('explicacion').notNull(),
  },
  (t) => [index('nomina_lineas_empleado').on(t.nominaEmpleadoId)],
)

export type Nomina = typeof nominas.$inferSelect
export type NominaEmpleado = typeof nominaEmpleados.$inferSelect
export type NominaLinea = typeof nominaLineas.$inferSelect
