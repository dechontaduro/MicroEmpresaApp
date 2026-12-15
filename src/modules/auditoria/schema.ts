import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** Registro de acciones importantes (quién hizo qué y cuándo). */
export const auditoria = sqliteTable(
  'auditoria',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    fecha: text('fecha').notNull(),
    /** Puede ser null en acciones sin sesión (p. ej. un intento de ingreso con usuario inexistente). */
    usuarioId: integer('usuario_id'),
    /** Copia del nombre de usuario, por si el usuario se renombra después. */
    usuario: text('usuario'),
    modulo: text('modulo').notNull(),
    accion: text('accion').notNull(),
    entidad: text('entidad'),
    entidadId: text('entidad_id'),
    detalle: text('detalle', { mode: 'json' }).$type<Record<string, unknown>>(),
  },
  (t) => [index('auditoria_fecha_idx').on(t.fecha)],
)

export type RegistroAuditoria = typeof auditoria.$inferSelect
