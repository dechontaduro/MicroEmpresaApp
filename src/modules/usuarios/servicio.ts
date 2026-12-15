import { registrarAuditoria } from '@/modules/auditoria/repository'
import {
  actualizarEstadoIngreso,
  actualizarUsuario,
  contarAdminsActivos,
  existeNombreUsuario,
  establecerClave,
  insertarUsuario,
  obtenerUsuario,
} from './repository'
import { ID_ROL_ADMIN } from './schema'
import { normalizarUsuario, validarClave, validarNombrePersona, validarNombreUsuario } from './validaciones'

import { ErrorNegocio } from '@/core/utils/errores'

export { ErrorNegocio }

function exigir(error: string | null) {
  if (error) throw new ErrorNegocio(error)
}

export interface DatosUsuario {
  nombre: string
  usuario: string
  rolId: number
  activo: boolean
}

/** Crea un usuario con clave temporal: deberá cambiarla al ingresar. */
export async function crearUsuario(datos: DatosUsuario & { claveTemporal: string }): Promise<number> {
  exigir(validarNombrePersona(datos.nombre))
  exigir(validarNombreUsuario(datos.usuario))
  exigir(validarClave(datos.claveTemporal))
  if (await existeNombreUsuario(datos.usuario)) throw new ErrorNegocio('Ya existe un usuario con ese nombre de usuario.')
  const id = await insertarUsuario({
    nombre: datos.nombre,
    usuario: datos.usuario,
    clave: datos.claveTemporal,
    rolId: datos.rolId,
    debeCambiarClave: true,
  })
  if (!datos.activo) await actualizarUsuario(id, { ...datos })
  await registrarAuditoria({
    modulo: 'usuarios',
    accion: 'crear',
    entidad: 'usuario',
    entidadId: id,
    detalle: { usuario: normalizarUsuario(datos.usuario), rolId: datos.rolId },
  })
  return id
}

/**
 * Actualiza un usuario. Reglas: nadie puede desactivarse a sí mismo y siempre
 * debe quedar al menos un administrador activo.
 */
export async function editarUsuario(id: number, datos: DatosUsuario, idActor: number) {
  exigir(validarNombrePersona(datos.nombre))
  exigir(validarNombreUsuario(datos.usuario))
  const actual = await obtenerUsuario(id)
  if (!actual) throw new ErrorNegocio('El usuario no existe.')
  if (await existeNombreUsuario(datos.usuario, id)) throw new ErrorNegocio('Ya existe un usuario con ese nombre de usuario.')
  if (id === idActor && !datos.activo) throw new ErrorNegocio('No puedes desactivar tu propio usuario.')

  const dejaDeSerAdminActivo =
    actual.rolId === ID_ROL_ADMIN && actual.activo && (datos.rolId !== ID_ROL_ADMIN || !datos.activo)
  if (dejaDeSerAdminActivo && (await contarAdminsActivos(id)) === 0)
    throw new ErrorNegocio('Debe quedar al menos un administrador activo.')

  await actualizarUsuario(id, datos)
  await registrarAuditoria({
    modulo: 'usuarios',
    accion: 'editar',
    entidad: 'usuario',
    entidadId: id,
    detalle: {
      usuario: normalizarUsuario(datos.usuario),
      rolId: datos.rolId,
      activo: datos.activo,
    },
  })
}

/** El administrador asigna una clave temporal; el usuario la cambia al ingresar. */
export async function restablecerClave(id: number, claveTemporal: string) {
  exigir(validarClave(claveTemporal))
  await establecerClave(id, claveTemporal, true)
  await registrarAuditoria({ modulo: 'usuarios', accion: 'restablecer_clave', entidad: 'usuario', entidadId: id })
}

export async function desbloquearUsuario(id: number) {
  await actualizarEstadoIngreso(id, { intentosFallidos: 0, bloqueadoHasta: null })
  await registrarAuditoria({ modulo: 'usuarios', accion: 'desbloquear', entidad: 'usuario', entidadId: id })
}
