import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const TIPOS_DOCUMENTO_PERSONA = ['CC', 'CE', 'TI', 'PPT', 'PA'] as const
export type TipoDocumentoPersona = (typeof TIPOS_DOCUMENTO_PERSONA)[number]

export const NOMBRES_TIPO_DOCUMENTO: Record<TipoDocumentoPersona, string> = {
  CC: 'Cédula de ciudadanía',
  CE: 'Cédula de extranjería',
  TI: 'Tarjeta de identidad',
  PPT: 'Permiso por protección temporal',
  PA: 'Pasaporte',
}

export const TIPOS_CUENTA = ['ahorros', 'corriente'] as const

/**
 * Datos personales. Si un empleado está activo o retirado se deduce de sus
 * contratos (tabla `contratos`), no se guarda aquí.
 */
export const empleados = sqliteTable(
  'empleados',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tipoDocumento: text('tipo_documento', { enum: TIPOS_DOCUMENTO_PERSONA }).notNull(),
    documento: text('documento').notNull(),
    nombres: text('nombres').notNull(),
    apellidos: text('apellidos').notNull(),
    fechaNacimiento: text('fecha_nacimiento'),
    telefono: text('telefono'),
    correo: text('correo'),
    direccion: text('direccion'),
    banco: text('banco'),
    tipoCuenta: text('tipo_cuenta', { enum: TIPOS_CUENTA }),
    numeroCuenta: text('numero_cuenta'),
    notas: text('notas'),
    creadoEn: text('creado_en').notNull(),
    actualizadoEn: text('actualizado_en').notNull(),
  },
  (t) => [uniqueIndex('empleados_documento_unico').on(t.tipoDocumento, t.documento)],
)

export type Empleado = typeof empleados.$inferSelect
/** Datos que se capturan en el formulario. */
export type DatosEmpleado = Omit<Empleado, 'id' | 'creadoEn' | 'actualizadoEn'>
