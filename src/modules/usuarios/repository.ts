import { and, asc, count, eq, ne } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import { generarHash } from '@/modules/auth/claves'
import { ID_ROL_ADMIN, permisosRol, roles, usuarios, type Usuario } from './schema'
import { normalizarUsuario } from './validaciones'

export type UsuarioConRol = Omit<Usuario, 'hashClave'> & { rolNombre: string }

const columnasPublicas = {
  id: usuarios.id,
  nombre: usuarios.nombre,
  usuario: usuarios.usuario,
  rolId: usuarios.rolId,
  activo: usuarios.activo,
  debeCambiarClave: usuarios.debeCambiarClave,
  intentosFallidos: usuarios.intentosFallidos,
  bloqueadoHasta: usuarios.bloqueadoHasta,
  ultimoIngreso: usuarios.ultimoIngreso,
  creadoEn: usuarios.creadoEn,
  actualizadoEn: usuarios.actualizadoEn,
  rolNombre: roles.nombre,
}

export async function contarUsuarios(): Promise<number> {
  const fila = await db.select({ n: count() }).from(usuarios).get()
  return fila?.n ?? 0
}

export async function listarUsuarios(): Promise<UsuarioConRol[]> {
  return db
    .select(columnasPublicas)
    .from(usuarios)
    .innerJoin(roles, eq(roles.id, usuarios.rolId))
    .orderBy(asc(usuarios.nombre))
    .all()
}

export async function obtenerUsuario(id: number): Promise<UsuarioConRol | null> {
  return (
    (await db
      .select(columnasPublicas)
      .from(usuarios)
      .innerJoin(roles, eq(roles.id, usuarios.rolId))
      .where(eq(usuarios.id, id))
      .get()) ?? null
  )
}

/** Incluye el hash: solo para el servicio de autenticación. */
export async function obtenerCredenciales(usuario: string): Promise<Usuario | null> {
  return (await db.select().from(usuarios).where(eq(usuarios.usuario, normalizarUsuario(usuario))).get()) ?? null
}

export async function obtenerHash(id: number): Promise<string | null> {
  const fila = await db.select({ hash: usuarios.hashClave }).from(usuarios).where(eq(usuarios.id, id)).get()
  return fila?.hash ?? null
}

export async function existeNombreUsuario(usuario: string, excluirId?: number): Promise<boolean> {
  const condicion = excluirId
    ? and(eq(usuarios.usuario, normalizarUsuario(usuario)), ne(usuarios.id, excluirId))
    : eq(usuarios.usuario, normalizarUsuario(usuario))
  return !!(await db.select({ id: usuarios.id }).from(usuarios).where(condicion).get())
}

export interface DatosNuevoUsuario {
  nombre: string
  usuario: string
  clave: string
  rolId: number
  debeCambiarClave: boolean
}

export async function insertarUsuario(datos: DatosNuevoUsuario): Promise<number> {
  const ahora = ahoraIso()
  const [fila] = await db
    .insert(usuarios)
    .values({
      nombre: datos.nombre.trim(),
      usuario: normalizarUsuario(datos.usuario),
      hashClave: await generarHash(datos.clave),
      rolId: datos.rolId,
      debeCambiarClave: datos.debeCambiarClave,
      creadoEn: ahora,
      actualizadoEn: ahora,
    })
    .returning({ id: usuarios.id })
  return fila!.id
}

export async function actualizarUsuario(
  id: number,
  datos: { nombre: string; usuario: string; rolId: number; activo: boolean },
) {
  await db
    .update(usuarios)
    .set({
      nombre: datos.nombre.trim(),
      usuario: normalizarUsuario(datos.usuario),
      rolId: datos.rolId,
      activo: datos.activo,
      actualizadoEn: ahoraIso(),
    })
    .where(eq(usuarios.id, id))
}

export async function establecerClave(id: number, clave: string, debeCambiarClave: boolean) {
  await db
    .update(usuarios)
    .set({
      hashClave: await generarHash(clave),
      debeCambiarClave,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      actualizadoEn: ahoraIso(),
    })
    .where(eq(usuarios.id, id))
}

export async function actualizarEstadoIngreso(
  id: number,
  estado: { intentosFallidos: number; bloqueadoHasta: string | null; ultimoIngreso?: string },
) {
  await db.update(usuarios).set(estado).where(eq(usuarios.id, id))
}

export async function contarAdminsActivos(excluirId?: number): Promise<number> {
  const condiciones = [eq(usuarios.rolId, ID_ROL_ADMIN), eq(usuarios.activo, true)]
  if (excluirId) condiciones.push(ne(usuarios.id, excluirId))
  const fila = await db.select({ n: count() }).from(usuarios).where(and(...condiciones)).get()
  return fila?.n ?? 0
}

/** Garantiza que exista el rol administrador del sistema (lo crea la migración 0002). */
export async function asegurarRolAdmin() {
  await db
    .insert(roles)
    .values({ id: ID_ROL_ADMIN, nombre: 'Administrador', descripcion: 'Acceso total a todos los módulos', esSistema: true })
    .onConflictDoNothing()
}

export async function listarRoles() {
  return db.select().from(roles).orderBy(asc(roles.id)).all()
}

export async function permisosDeRol(rolId: number) {
  return db
    .select({ modulo: permisosRol.modulo, puedeVer: permisosRol.puedeVer, puedeEditar: permisosRol.puedeEditar })
    .from(permisosRol)
    .where(eq(permisosRol.rolId, rolId))
    .all()
}
