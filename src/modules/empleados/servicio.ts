import { enTransaccion } from '@/core/db/transaccion'
import { ErrorNegocio, exigirSinErrores } from '@/core/utils/errores'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { contarContratos } from '@/modules/contratacion/repository'
import { actualizarEmpleado, borrarEmpleado, buscarPorDocumento, obtenerEmpleado } from './repository'
import type { DatosEmpleado } from './schema'
import { normalizarEmpleado, validarEmpleado } from './validaciones'

export async function editarEmpleado(id: number, datos: DatosEmpleado) {
  const e = normalizarEmpleado(datos)
  exigirSinErrores(validarEmpleado(e))
  if (!(await obtenerEmpleado(id))) throw new ErrorNegocio('El empleado no existe.')
  const otro = await buscarPorDocumento(e.tipoDocumento, e.documento, id)
  if (otro) throw new ErrorNegocio(`Ese documento ya es de ${otro.nombres} ${otro.apellidos}.`)
  await enTransaccion(async () => {
    await actualizarEmpleado(id, e)
    // Solo los campos de identificación: los datos de contacto y bancarios no van a la auditoría.
    await registrarAuditoria({
      modulo: 'empleados',
      accion: 'editar',
      entidad: 'empleado',
      entidadId: id,
      detalle: { tipoDocumento: e.tipoDocumento, documento: e.documento, nombre: `${e.nombres} ${e.apellidos}` },
    })
  })
}

/** Solo se puede borrar un empleado sin contratos (registrado por error). */
export async function eliminarEmpleado(id: number) {
  const e = await obtenerEmpleado(id)
  if (!e) throw new ErrorNegocio('El empleado no existe.')
  if ((await contarContratos(id)) > 0)
    throw new ErrorNegocio('El empleado tiene contratos. Borra primero sus contratos o registra su retiro.')
  await enTransaccion(async () => {
    await borrarEmpleado(id)
    await registrarAuditoria({
      modulo: 'empleados',
      accion: 'eliminar',
      entidad: 'empleado',
      entidadId: id,
      detalle: { nombre: `${e.nombres} ${e.apellidos}` },
    })
  })
}
