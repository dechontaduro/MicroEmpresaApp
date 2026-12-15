import { enTransaccion } from '@/core/db/transaccion'
import { ErrorNegocio, exigirSinErrores } from '@/core/utils/errores'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { obtenerContrato } from '@/modules/contratacion/repository'
import { exigirMesesAbiertos } from '@/modules/nomina/cierres'
import { actualizarNovedad, borrarNovedad, insertarNovedad, novedadesDeContrato, obtenerNovedad } from './repository'
import { esIncapacidad, validarNovedad } from './reglas'
import type { DatosNovedad } from './schema'

function normalizar(d: DatosNovedad): DatosNovedad {
  const previos = d.diasPrevios === null || d.diasPrevios === undefined || String(d.diasPrevios) === '' ? null : Number(d.diasPrevios)
  return { ...d, diasPrevios: esIncapacidad(d.tipo) && previos ? previos : null, nota: d.nota?.trim() || null }
}

async function validar(d: DatosNovedad, excluirId?: number) {
  const contrato = await obtenerContrato(d.contratoId)
  if (!contrato) throw new ErrorNegocio('El contrato no existe.')
  exigirSinErrores(validarNovedad(d, contrato, await novedadesDeContrato(d.contratoId), excluirId))
  return contrato
}

export async function crearNovedad(datos: DatosNovedad): Promise<number> {
  const d = normalizar(datos)
  const contrato = await validar(d)
  await exigirMesesAbiertos(d.contratoId, d.fechaInicio, d.fechaFin)
  return enTransaccion(async () => {
    const id = await insertarNovedad(d)
    await registrarAuditoria({
      modulo: 'novedades',
      accion: 'crear',
      entidad: 'novedad',
      entidadId: id,
      detalle: { empleadoId: contrato.empleadoId, contratoId: d.contratoId, tipo: d.tipo, fechaInicio: d.fechaInicio, fechaFin: d.fechaFin },
    })
    return id
  })
}

export async function editarNovedad(id: number, datos: DatosNovedad) {
  const actual = await obtenerNovedad(id)
  if (!actual) throw new ErrorNegocio('La novedad no existe.')
  const d = normalizar({ ...datos, contratoId: actual.contratoId })
  await validar(d, id)
  // Se revisan el rango anterior y el nuevo: los dos cambian el cálculo.
  await exigirMesesAbiertos(d.contratoId, actual.fechaInicio, actual.fechaFin)
  await exigirMesesAbiertos(d.contratoId, d.fechaInicio, d.fechaFin)
  await enTransaccion(async () => {
    await actualizarNovedad(id, d)
    await registrarAuditoria({
      modulo: 'novedades',
      accion: 'editar',
      entidad: 'novedad',
      entidadId: id,
      detalle: { contratoId: d.contratoId, tipo: d.tipo, fechaInicio: d.fechaInicio, fechaFin: d.fechaFin },
    })
  })
}

export async function eliminarNovedad(id: number) {
  const actual = await obtenerNovedad(id)
  if (!actual) throw new ErrorNegocio('La novedad no existe.')
  await exigirMesesAbiertos(actual.contratoId, actual.fechaInicio, actual.fechaFin)
  await enTransaccion(async () => {
    await borrarNovedad(id)
    await registrarAuditoria({
      modulo: 'novedades',
      accion: 'eliminar',
      entidad: 'novedad',
      entidadId: id,
      detalle: { contratoId: actual.contratoId, tipo: actual.tipo, fechaInicio: actual.fechaInicio, fechaFin: actual.fechaFin },
    })
  })
}
