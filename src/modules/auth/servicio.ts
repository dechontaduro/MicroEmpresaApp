import { registrarAuditoria } from '@/modules/auditoria/repository'
import { guardarEmpresa } from '@/modules/parametros/repository'
import type { NuevaEmpresa } from '@/modules/parametros/schema'
import {
  actualizarEstadoIngreso,
  asegurarRolAdmin,
  contarUsuarios,
  establecerClave,
  insertarUsuario,
  obtenerCredenciales,
  obtenerHash,
  obtenerUsuario,
  permisosDeRol,
} from '@/modules/usuarios/repository'
import { ID_ROL_ADMIN } from '@/modules/usuarios/schema'
import { ErrorNegocio } from '@/modules/usuarios/servicio'
import { validarClave, validarNombrePersona, validarNombreUsuario } from '@/modules/usuarios/validaciones'
import type { PermisoModulo } from '@/core/permisos'
import { ahoraIso } from '@/core/utils/fechas'
import { estaBloqueado, registrarFallo } from './bloqueo'
import { verificarClave } from './claves'

export interface UsuarioSesion {
  id: number
  nombre: string
  usuario: string
  rolId: number
  rolNombre: string
  esAdmin: boolean
  debeCambiarClave: boolean
  permisos: PermisoModulo[]
}

export type ResultadoIngreso =
  | { ok: true; usuario: UsuarioSesion }
  | { ok: false; motivo: 'credenciales' | 'inactivo' }
  | { ok: false; motivo: 'bloqueado'; hasta: string }

/** Carga los datos de sesión de un usuario activo, o null si no existe o está inactivo. */
export async function cargarUsuarioSesion(id: number): Promise<UsuarioSesion | null> {
  const u = await obtenerUsuario(id)
  if (!u || !u.activo) return null
  return {
    id: u.id,
    nombre: u.nombre,
    usuario: u.usuario,
    rolId: u.rolId,
    rolNombre: u.rolNombre,
    esAdmin: u.rolId === ID_ROL_ADMIN,
    debeCambiarClave: u.debeCambiarClave,
    permisos: await permisosDeRol(u.rolId),
  }
}

export async function ingresar(usuario: string, clave: string, ahora: Date = new Date()): Promise<ResultadoIngreso> {
  const cred = await obtenerCredenciales(usuario)
  if (!cred) {
    await registrarAuditoria({ modulo: 'auth', accion: 'ingreso_fallido', actor: null, detalle: { usuario } })
    return { ok: false, motivo: 'credenciales' }
  }
  const actor = { id: cred.id, usuario: cred.usuario }

  if (estaBloqueado(cred.bloqueadoHasta, ahora)) return { ok: false, motivo: 'bloqueado', hasta: cred.bloqueadoHasta! }

  if (!(await verificarClave(clave, cred.hashClave))) {
    const estado = registrarFallo(cred.intentosFallidos, ahora)
    await actualizarEstadoIngreso(cred.id, estado)
    await registrarAuditoria({ modulo: 'auth', accion: 'ingreso_fallido', actor })
    if (estado.bloqueadoHasta) {
      await registrarAuditoria({ modulo: 'auth', accion: 'bloqueo', actor })
      return { ok: false, motivo: 'bloqueado', hasta: estado.bloqueadoHasta }
    }
    return { ok: false, motivo: 'credenciales' }
  }

  if (!cred.activo) return { ok: false, motivo: 'inactivo' }

  await actualizarEstadoIngreso(cred.id, { intentosFallidos: 0, bloqueadoHasta: null, ultimoIngreso: ahora.toISOString() })
  await registrarAuditoria({ modulo: 'auth', accion: 'ingreso', actor })
  return { ok: true, usuario: (await cargarUsuarioSesion(cred.id))! }
}

export async function cambiarClave(id: number, actual: string, nueva: string) {
  const hash = await obtenerHash(id)
  if (!hash || !(await verificarClave(actual, hash))) throw new ErrorNegocio('La contraseña actual no es correcta.')
  const error = validarClave(nueva)
  if (error) throw new ErrorNegocio(error)
  if (actual === nueva) throw new ErrorNegocio('La nueva contraseña debe ser distinta de la actual.')
  await establecerClave(id, nueva, false)
  await registrarAuditoria({ modulo: 'auth', accion: 'cambiar_clave', entidad: 'usuario', entidadId: id })
}

export interface DatosBaseNueva {
  empresa: Omit<NuevaEmpresa, 'id' | 'actualizadoEn'>
  admin: { nombre: string; usuario: string; clave: string }
}

/** Primer arranque: registra la empresa y el usuario administrador. Solo si no hay usuarios. */
export async function crearBaseNueva(datos: DatosBaseNueva): Promise<number> {
  if ((await contarUsuarios()) > 0) throw new ErrorNegocio('La base ya tiene usuarios.')
  for (const error of [
    validarNombrePersona(datos.admin.nombre),
    validarNombreUsuario(datos.admin.usuario),
    validarClave(datos.admin.clave),
  ]) {
    if (error) throw new ErrorNegocio(error)
  }
  await guardarEmpresa(datos.empresa)
  await asegurarRolAdmin()
  const id = await insertarUsuario({ ...datos.admin, rolId: ID_ROL_ADMIN, debeCambiarClave: false })
  await registrarAuditoria({
    modulo: 'auth',
    accion: 'crear_base',
    actor: { id, usuario: datos.admin.usuario.trim().toLowerCase() },
    detalle: { fecha: ahoraIso() },
  })
  return id
}
