import { calcularNominaMes, ErrorNomina, alPeso, type NovedadNomina, type ResultadoNomina } from '@/core/nomina-engine'
import { primerDiaMes, ultimoDiaMes } from '@/core/nomina-engine/dias'
import { enTransaccion } from '@/core/db/transaccion'
import { ErrorNegocio } from '@/core/utils/errores'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { todosLosContratos } from '@/modules/contratacion/repository'
import type { ContratoConSalarios } from '@/modules/contratacion/reglas'
import { listarEmpleados } from '@/modules/empleados/repository'
import { novedadesEntre } from '@/modules/novedades/repository'
import { obtenerParametros } from '@/modules/parametros/repository'
import { nombreMes } from './cierres'
import {
  borrarEmpleadosDeNomina,
  borrarNomina,
  buscarNominaMes,
  empleadosDeNomina,
  fijarEstado,
  insertarEmpleadoNomina,
  insertarNomina,
  marcarCalculada,
  obtenerNomina,
  type FilaEmpleadoNomina,
} from './repository'
import type { Nomina } from './schema'

/**
 * Primera quincena: la mitad del salario y del auxilio del mes (sin pasar del
 * neto). La segunda paga el resto, con las novedades y las deducciones.
 * Si el contrato empieza después del 15, todo se paga en la segunda.
 */
export function calcularPrimeraQuincena(r: ResultadoNomina): number {
  if (Number(r.desde.slice(8, 10)) > 15) return 0
  const base = r.lineas.filter((l) => l.concepto === 'salario' || l.concepto === 'auxilio_transporte').reduce((s, l) => s + l.valor, 0)
  return Math.max(0, Math.min(r.totales.neto, alPeso(base / 2)))
}

/** Calcula todos los contratos vigentes en el mes con los datos actuales. */
async function calcularMes(anio: number, mes: number, diasLaborados: Map<number, number | null>): Promise<FilaEmpleadoNomina[]> {
  const parametros = await obtenerParametros(anio)
  if (!parametros) throw new ErrorNegocio(`Registra primero los parámetros de ${anio} (salario mínimo, auxilio, porcentajes).`)

  const inicio = primerDiaMes(anio, mes)
  const fin = ultimoDiaMes(anio, mes)
  const [contratos, empleados, novedades] = await Promise.all([todosLosContratos(), listarEmpleados(), novedadesEntre(inicio, fin)])
  const vigentes = contratos.filter((c: ContratoConSalarios) => c.fechaIngreso <= fin && (!c.fechaRetiro || c.fechaRetiro >= inicio))

  return vigentes.map((c) => {
    const e = empleados.find((x) => x.id === c.empleadoId)!
    const dias = c.jornada === 'por_dias' ? (diasLaborados.get(c.id) ?? null) : null
    const fila: FilaEmpleadoNomina = {
      contratoId: c.id,
      nombre: `${e.nombres} ${e.apellidos}`,
      documento: `${e.tipoDocumento} ${e.documento}`,
      cargo: c.cargo,
      periodicidadPago: c.periodicidadPago,
      diasLaborados: dias,
      resultado: null,
      pagoPrimeraQuincena: 0,
      error: null,
    }
    if (c.jornada === 'por_dias' && dias === null) {
      fila.error = 'Indica los días trabajados en el mes.'
      return fila
    }
    const propias: NovedadNomina[] = novedades
      .filter((n) => n.contratoId === c.id)
      .map((n) => ({ tipo: n.tipo, fechaInicio: n.fechaInicio, fechaFin: n.fechaFin, diasPrevios: n.diasPrevios ?? undefined }))
    try {
      const r = calcularNominaMes({ anio, mes, contrato: c, parametros, novedades: propias, diasLaborados: dias ?? undefined })
      fila.resultado = r
      if (r && c.periodicidadPago === 'quincenal') fila.pagoPrimeraQuincena = calcularPrimeraQuincena(r)
    } catch (e) {
      if (!(e instanceof ErrorNomina)) throw e
      fila.error = e.message
    }
    return fila
  })
}

async function guardarCalculo(nominaId: number, filas: FilaEmpleadoNomina[]) {
  await borrarEmpleadosDeNomina(nominaId)
  for (const f of filas) await insertarEmpleadoNomina(nominaId, f)
  await marcarCalculada(nominaId)
}

async function nominaEnBorrador(id: number): Promise<Nomina> {
  const n = await obtenerNomina(id)
  if (!n) throw new ErrorNegocio('La nómina no existe.')
  if (n.estado === 'cerrada') throw new ErrorNegocio(`La nómina de ${nombreMes(n.anio, n.mes)} está cerrada. Reábrela para cambiarla.`)
  return n
}

const claveAuditoria = (n: { anio: number; mes: number }) => `${n.anio}-${String(n.mes).padStart(2, '0')}`

/** Crea el borrador del mes y lo calcula. */
export async function generarNomina(anio: number, mes: number, origen: Nomina['origen'] = 'sistema'): Promise<number> {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) throw new ErrorNegocio('Elige un mes válido.')
  if (await buscarNominaMes(anio, mes)) throw new ErrorNegocio(`Ya existe la nómina de ${nombreMes(anio, mes)}.`)
  const filas = await calcularMes(anio, mes, new Map())
  if (!filas.length) throw new ErrorNegocio(`No hay contratos vigentes en ${nombreMes(anio, mes)}.`)
  return enTransaccion(async () => {
    const id = await insertarNomina(anio, mes, origen)
    await guardarCalculo(id, filas)
    await registrarAuditoria({ modulo: 'nomina', accion: 'generar', entidad: 'nomina', entidadId: claveAuditoria({ anio, mes }), detalle: { nominaId: id, empleados: filas.length } })
    return id
  })
}

/**
 * Vuelve a calcular el borrador con los datos actuales. `diasLaborados`
 * cambia los días de la jornada por días; los demás se conservan.
 */
export async function recalcularNomina(id: number, diasLaborados: Record<number, number | null> = {}) {
  const n = await nominaEnBorrador(id)
  for (const [contratoId, dias] of Object.entries(diasLaborados))
    if (dias !== null && (!Number.isInteger(dias) || dias < 0 || dias > 30))
      throw new ErrorNegocio(`Los días trabajados deben ser un número entero entre 0 y 30 (contrato ${contratoId}).`)
  const previos = await empleadosDeNomina(id)
  const dias = new Map<number, number | null>(previos.map((p) => [p.contratoId, p.diasLaborados]))
  for (const [contratoId, valor] of Object.entries(diasLaborados)) dias.set(Number(contratoId), valor)
  const filas = await calcularMes(n.anio, n.mes, dias)
  await enTransaccion(() => guardarCalculo(id, filas))
  return filas
}

/**
 * Cierra el mes. Antes recalcula: si algo cambió desde el último cálculo se
 * guarda el nuevo cálculo y se pide revisarlo antes de cerrar.
 */
export async function cerrarNomina(id: number, usuarioId: number | null) {
  const n = await nominaEnBorrador(id)
  const antes = await empleadosDeNomina(id)
  const filas = await recalcularNomina(id)
  const conError = filas.filter((f) => f.error)
  if (conError.length) throw new ErrorNegocio(`Hay ${conError.length === 1 ? 'un empleado' : `${conError.length} empleados`} con datos por completar: ${conError.map((f) => f.nombre).join(', ')}.`)
  if (!filas.some((f) => f.resultado)) throw new ErrorNegocio('La nómina no tiene empleados para pagar.')

  const resumen = (contratoId: number, neto: number, aportes: number) => `${contratoId}:${neto}:${aportes}`
  const previo = antes.map((a) => resumen(a.contratoId, a.neto, a.aportesEmpleador)).sort().join('|')
  const nuevo = filas.map((f) => resumen(f.contratoId, f.resultado?.totales.neto ?? 0, f.resultado?.totales.aportesEmpleador ?? 0)).sort().join('|')
  if (previo !== nuevo)
    throw new ErrorNegocio('Los datos cambiaron desde el último cálculo (novedades, salarios o contratos). La nómina ya se recalculó: revísala y vuelve a cerrarla.')

  await enTransaccion(async () => {
    await fijarEstado(id, 'cerrada', usuarioId)
    await registrarAuditoria({
      modulo: 'nomina',
      accion: 'cerrar',
      entidad: 'nomina',
      entidadId: claveAuditoria(n),
      detalle: { nominaId: id, neto: filas.reduce((s, f) => s + (f.resultado?.totales.neto ?? 0), 0) },
    })
  })
}

export async function reabrirNomina(id: number) {
  const n = await obtenerNomina(id)
  if (!n) throw new ErrorNegocio('La nómina no existe.')
  if (n.estado !== 'cerrada') throw new ErrorNegocio('La nómina no está cerrada.')
  await enTransaccion(async () => {
    await fijarEstado(id, 'borrador', null)
    await registrarAuditoria({ modulo: 'nomina', accion: 'reabrir', entidad: 'nomina', entidadId: claveAuditoria(n), detalle: { nominaId: id } })
  })
}

export async function eliminarNomina(id: number) {
  const n = await nominaEnBorrador(id)
  await enTransaccion(async () => {
    await borrarNomina(id)
    await registrarAuditoria({ modulo: 'nomina', accion: 'eliminar', entidad: 'nomina', entidadId: claveAuditoria(n), detalle: { nominaId: id } })
  })
}
