import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** Rol del sistema que siempre existe y tiene todos los permisos. */
export const ID_ROL_ADMIN = 1

export const roles = sqliteTable('roles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nombre: text('nombre').notNull().unique(),
  descripcion: text('descripcion'),
  /** Los roles del sistema no se pueden borrar ni cambiar de permisos. */
  esSistema: integer('es_sistema', { mode: 'boolean' }).notNull().default(false),
})

export const permisosRol = sqliteTable(
  'permisos_rol',
  {
    rolId: integer('rol_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    modulo: text('modulo').notNull(),
    puedeVer: integer('puede_ver', { mode: 'boolean' }).notNull().default(false),
    puedeEditar: integer('puede_editar', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.rolId, t.modulo] })],
)

export const usuarios = sqliteTable('usuarios', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nombre: text('nombre').notNull(),
  /** Nombre de usuario en minúsculas, único. */
  usuario: text('usuario').notNull().unique(),
  hashClave: text('hash_clave').notNull(),
  rolId: integer('rol_id')
    .notNull()
    .references(() => roles.id),
  activo: integer('activo', { mode: 'boolean' }).notNull().default(true),
  /** true cuando el administrador asignó una clave temporal. */
  debeCambiarClave: integer('debe_cambiar_clave', { mode: 'boolean' }).notNull().default(false),
  intentosFallidos: integer('intentos_fallidos').notNull().default(0),
  bloqueadoHasta: text('bloqueado_hasta'),
  ultimoIngreso: text('ultimo_ingreso'),
  creadoEn: text('creado_en').notNull(),
  actualizadoEn: text('actualizado_en').notNull(),
})

export type Rol = typeof roles.$inferSelect
export type Usuario = typeof usuarios.$inferSelect
export type NuevoUsuario = typeof usuarios.$inferInsert
