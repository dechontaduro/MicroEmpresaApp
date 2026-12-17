import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const TIPOS_PERSONA = ['natural', 'juridica'] as const
export type TipoPersona = (typeof TIPOS_PERSONA)[number]

export const TIPOS_DOCUMENTO_EMPRESA = ['NIT', 'CC', 'CE'] as const

export const CLASES_ARL = ['I', 'II', 'III', 'IV', 'V'] as const
export type ClaseArl = (typeof CLASES_ARL)[number]
export type TarifasArl = Record<ClaseArl, number>

/** Tramo del Fondo de Solidaridad Pensional: desde/hasta en número de SMMLV. */
export interface TramoSolidaridad {
  desdeSmmlv: number
  /** null = sin límite superior. */
  hastaSmmlv: number | null
  porcentaje: number
}

/** Datos del empleador. Siempre hay un solo registro (id = 1). */
export const empresa = sqliteTable('empresa', {
  id: integer('id').primaryKey(),
  nombre: text('nombre').notNull(),
  tipoDocumento: text('tipo_documento', { enum: TIPOS_DOCUMENTO_EMPRESA }).notNull(),
  documento: text('documento').notNull(),
  tipoPersona: text('tipo_persona', { enum: TIPOS_PERSONA }).notNull(),
  direccion: text('direccion'),
  telefono: text('telefono'),
  correo: text('correo'),
  /** Si el auxilio de transporte se reparte entre las dos quincenas (true) o se paga todo en la segunda. */
  auxilioPrimeraQuincena: integer('auxilio_primera_quincena', { mode: 'boolean' }).notNull().default(true),
  /** Ícono de la app (imagen PNG cuadrada en data URL). Va en la base para que se sincronice. */
  logo: text('logo'),
  actualizadoEn: text('actualizado_en').notNull(),
})

/**
 * Parámetros legales de un año. Los porcentajes se guardan en puntos
 * porcentuales (8.5 = 8,5 %) y los valores en pesos como enteros.
 */
export const parametrosAnuales = sqliteTable('parametros_anuales', {
  anio: integer('anio').primaryKey(),
  smmlv: integer('smmlv').notNull(),
  auxilioTransporte: integer('auxilio_transporte').notNull(),
  /** El auxilio de transporte se paga a quien gane hasta este número de SMMLV. */
  topeAuxilioSmmlv: real('tope_auxilio_smmlv').notNull(),
  saludEmpleado: real('salud_empleado').notNull(),
  saludEmpleador: real('salud_empleador').notNull(),
  pensionEmpleado: real('pension_empleado').notNull(),
  pensionEmpleador: real('pension_empleador').notNull(),
  caja: real('caja').notNull(),
  icbf: real('icbf').notNull(),
  sena: real('sena').notNull(),
  /** Exoneración de salud empleador, SENA e ICBF (art. 114-1 del Estatuto Tributario). */
  aplicaExoneracion114: integer('aplica_exoneracion_114', { mode: 'boolean' }).notNull(),
  /** Porcentaje del salario que se reconoce en incapacidad general (66,67 %). */
  incapacidadGeneral: real('incapacidad_general').notNull(),
  tarifasArl: text('tarifas_arl', { mode: 'json' }).$type<TarifasArl>().notNull(),
  fondoSolidaridad: text('fondo_solidaridad', { mode: 'json' }).$type<TramoSolidaridad[]>().notNull(),
  notas: text('notas'),
  actualizadoEn: text('actualizado_en').notNull(),
})

export type Empresa = typeof empresa.$inferSelect
export type NuevaEmpresa = typeof empresa.$inferInsert
export type ParametrosAnio = typeof parametrosAnuales.$inferSelect
export type NuevoParametrosAnio = typeof parametrosAnuales.$inferInsert
/** Datos editables de un año (el año es obligatorio porque es la llave). */
export type DatosParametrosAnio = Omit<NuevoParametrosAnio, 'actualizadoEn' | 'anio'> & { anio: number }
