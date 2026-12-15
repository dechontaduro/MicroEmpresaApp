import { enTransaccion } from '@/core/db/transaccion'
import { contarLiquidacionesDeContrato, contarPagosDeContrato } from '@/modules/liquidaciones/repository'
import { ErrorNegocio, exigirSinErrores } from '@/core/utils/errores'
import { formatearFecha, partesFecha } from '@/core/utils/fechas'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { buscarPorDocumento, insertarEmpleado, obtenerEmpleado } from '@/modules/empleados/repository'
import type { DatosEmpleado } from '@/modules/empleados/schema'
import { normalizarEmpleado, validarEmpleado } from '@/modules/empleados/validaciones'
import { exigirMesesAbiertos } from '@/modules/nomina/cierres'
import { novedadesDeContrato } from '@/modules/novedades/repository'
import { obtenerParametros } from '@/modules/parametros/repository'
import {
  actualizarCondiciones,
  actualizarSalario,
  borrarContrato,
  borrarSalario,
  contratosDeEmpleado,
  fijarRetiro,
  insertarContrato,
  insertarSalario,
  obtenerContrato,
} from './repository'
import {
  avisosSalario,
  contratoQueSeCruza,
  normalizarCondiciones,
  tipoSalarioDeJornada,
  validarCondiciones,
  validarSalario,
  type ContratoConSalarios,
} from './reglas'
import type { CondicionesContrato, Contrato, DatosSalario, MotivoRetiro, MotivoSalario } from './schema'

export interface DatosRetiro {
  fecha: string
  motivo: MotivoRetiro
}

export interface DatosNuevoContrato {
  condiciones: CondicionesContrato
  /** Salario inicial: mensual, o por día si la jornada es por días. */
  salarioInicial: number
  /** Para cargar contratos que ya terminaron (años anteriores). */
  retiro?: DatosRetiro | null
}

async function contratoExistente(id: number): Promise<ContratoConSalarios> {
  const c = await obtenerContrato(id)
  if (!c) throw new ErrorNegocio('El contrato no existe.')
  return c
}

function mensajeCruce(otro: Pick<Contrato, 'fechaIngreso' | 'fechaRetiro'>): string {
  const fin = otro.fechaRetiro ? formatearFecha(otro.fechaRetiro) : 'hoy (sigue vigente)'
  return `Se cruza con el contrato del ${formatearFecha(otro.fechaIngreso)} a ${fin}. Un empleado no puede tener dos contratos al mismo tiempo.`
}

function validarRetiro(retiro: DatosRetiro, contrato: Pick<ContratoConSalarios, 'fechaIngreso' | 'salarios'>): string[] {
  const errores: string[] = []
  try {
    partesFecha(retiro.fecha)
  } catch {
    return ['Indica la fecha de retiro.']
  }
  if (!retiro.motivo) errores.push('Indica el motivo del retiro.')
  if (retiro.fecha < contrato.fechaIngreso) errores.push('El retiro no puede ser anterior al ingreso.')
  const ultimo = contrato.salarios.at(-1)
  if (ultimo && ultimo.vigenteDesde > retiro.fecha)
    errores.push(`Hay un salario que rige desde el ${formatearFecha(ultimo.vigenteDesde)}, después de la fecha de retiro.`)
  return errores
}

/**
 * Valida un contrato nuevo para el empleado (todavía no guardado) y lo devuelve
 * normalizado. `otros` son los contratos que ya tiene el empleado.
 */
function prepararContrato(datos: DatosNuevoContrato, otros: Contrato[]): CondicionesContrato {
  const c = normalizarCondiciones(datos.condiciones)
  exigirSinErrores(validarCondiciones(c))
  const salario: DatosSalario = { vigenteDesde: c.fechaIngreso, tipoSalario: tipoSalarioDeJornada(c.jornada), valor: datos.salarioInicial, motivo: 'inicial' }
  if (datos.retiro) exigirSinErrores(validarRetiro(datos.retiro, { fechaIngreso: c.fechaIngreso, salarios: [] }))
  exigirSinErrores(validarSalario(salario, { fechaIngreso: c.fechaIngreso, fechaRetiro: datos.retiro?.fecha ?? null }, []))
  const cruce = contratoQueSeCruza({ fechaIngreso: c.fechaIngreso, fechaRetiro: datos.retiro?.fecha ?? null }, otros)
  if (cruce) throw new ErrorNegocio(mensajeCruce(cruce))
  return c
}

async function guardarContrato(empleadoId: number, c: CondicionesContrato, datos: DatosNuevoContrato): Promise<number> {
  const id = await insertarContrato(empleadoId, c)
  await insertarSalario(id, {
    vigenteDesde: c.fechaIngreso,
    tipoSalario: tipoSalarioDeJornada(c.jornada),
    valor: datos.salarioInicial,
    motivo: 'inicial',
  })
  if (datos.retiro) await fijarRetiro(id, datos.retiro)
  return id
}

/** Incorporación: crea el empleado, su contrato y su salario inicial (todo o nada). */
export async function incorporarEmpleado(empleado: DatosEmpleado, contrato: DatosNuevoContrato) {
  const e = normalizarEmpleado(empleado)
  exigirSinErrores(validarEmpleado(e))
  const c = prepararContrato(contrato, [])
  await exigirMesesAbiertos(null, c.fechaIngreso, contrato.retiro?.fecha ?? null)
  const existente = await buscarPorDocumento(e.tipoDocumento, e.documento)
  if (existente)
    throw new ErrorNegocio(
      `Ya existe un empleado con ese documento (${existente.nombres} ${existente.apellidos}). Para volver a contratarlo usa "Reingreso" desde su ficha.`,
    )

  return enTransaccion(async () => {
    const empleadoId = await insertarEmpleado(e)
    const contratoId = await guardarContrato(empleadoId, c, contrato)
    await registrarAuditoria({
      modulo: 'empleados',
      accion: 'incorporar',
      entidad: 'empleado',
      entidadId: empleadoId,
      detalle: { contratoId, fechaIngreso: c.fechaIngreso, cargo: c.cargo },
    })
    return { empleadoId, contratoId }
  })
}

/** Reingreso o carga de un contrato anterior para un empleado que ya existe. */
export async function crearContrato(empleadoId: number, datos: DatosNuevoContrato): Promise<number> {
  if (!(await obtenerEmpleado(empleadoId))) throw new ErrorNegocio('El empleado no existe.')
  const otros = await contratosDeEmpleado(empleadoId)
  const c = prepararContrato(datos, otros)
  await exigirMesesAbiertos(null, c.fechaIngreso, datos.retiro?.fecha ?? null)
  return enTransaccion(async () => {
    const id = await guardarContrato(empleadoId, c, datos)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: otros.length ? 'reingreso' : 'crear',
      entidad: 'contrato',
      entidadId: id,
      detalle: { empleadoId, fechaIngreso: c.fechaIngreso, cargo: c.cargo },
    })
    return id
  })
}

/**
 * Corrige las condiciones de un contrato. Si cambia la fecha de ingreso, el
 * salario inicial se mueve con ella; `salarioInicial` corrige su valor.
 */
export async function editarContrato(id: number, condiciones: CondicionesContrato, salarioInicial: number) {
  const actual = await contratoExistente(id)
  const c = normalizarCondiciones(condiciones)
  exigirSinErrores(validarCondiciones(c))

  const [inicial, ...siguientes] = actual.salarios
  const tipoSalario = tipoSalarioDeJornada(c.jornada)
  const errores: string[] = []
  if (inicial && siguientes.length && inicial.tipoSalario !== tipoSalario)
    errores.push('Este contrato ya tiene ajustes de salario: no se puede cambiar entre jornada por días y jornada mensual. Registra el retiro y un contrato nuevo.')
  if (siguientes[0] && siguientes[0].vigenteDesde <= c.fechaIngreso)
    errores.push(`Hay un ajuste de salario desde el ${formatearFecha(siguientes[0].vigenteDesde)}: el ingreso debe ser anterior.`)
  if (actual.fechaRetiro && actual.fechaRetiro < c.fechaIngreso) errores.push('El ingreso no puede ser posterior al retiro.')
  if (!Number.isInteger(salarioInicial) || salarioInicial <= 0) errores.push('El salario inicial debe ser mayor que cero.')
  exigirSinErrores(errores)

  const otros = await contratosDeEmpleado(actual.empleadoId)
  const cruce = contratoQueSeCruza({ fechaIngreso: c.fechaIngreso, fechaRetiro: actual.fechaRetiro }, otros, id)
  if (cruce) throw new ErrorNegocio(mensajeCruce(cruce))

  const novedadPrevia = (await novedadesDeContrato(id)).find((n) => n.fechaInicio < c.fechaIngreso)
  if (novedadPrevia) throw new ErrorNegocio(`Hay una novedad desde el ${formatearFecha(novedadPrevia.fechaInicio)}, antes del nuevo ingreso.`)

  // Solo bloquean los cambios que alteran el cálculo de la nómina.
  const cambiaCalculo =
    c.fechaIngreso !== actual.fechaIngreso ||
    c.jornada !== actual.jornada ||
    c.diasSemana !== actual.diasSemana ||
    c.modalidadCotizacion !== actual.modalidadCotizacion ||
    c.aportaSalud !== actual.aportaSalud ||
    c.claseRiesgoArl !== actual.claseRiesgoArl ||
    (inicial !== undefined && inicial.valor !== salarioInicial)
  if (cambiaCalculo) {
    await exigirMesesAbiertos(id, '1900-01-01', null)
    if (c.fechaIngreso < actual.fechaIngreso) await exigirMesesAbiertos(null, c.fechaIngreso, actual.fechaIngreso)
  }

  await enTransaccion(async () => {
    await actualizarCondiciones(id, c)
    if (inicial) await actualizarSalario(inicial.id, { vigenteDesde: c.fechaIngreso, valor: salarioInicial, tipoSalario })
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'editar',
      entidad: 'contrato',
      entidadId: id,
      detalle: { empleadoId: actual.empleadoId, fechaIngreso: c.fechaIngreso, cargo: c.cargo },
    })
  })
}

export interface DatosAjusteSalario {
  vigenteDesde: string
  valor: number
  motivo: Exclude<MotivoSalario, 'inicial'>
  nota?: string | null
}

export async function ajustarSalario(contratoId: number, datos: DatosAjusteSalario): Promise<number> {
  const contrato = await contratoExistente(contratoId)
  const salario: DatosSalario = { ...datos, tipoSalario: tipoSalarioDeJornada(contrato.jornada) }
  exigirSinErrores(validarSalario(salario, contrato, contrato.salarios))
  await exigirMesesAbiertos(contratoId, datos.vigenteDesde, null)
  return enTransaccion(async () => {
    const id = await insertarSalario(contratoId, salario)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'ajustar_salario',
      entidad: 'contrato',
      entidadId: contratoId,
      detalle: { empleadoId: contrato.empleadoId, vigenteDesde: datos.vigenteDesde, valor: datos.valor, motivo: datos.motivo },
    })
    return id
  })
}

/** Borra un ajuste de salario registrado por error. El salario inicial no se borra. */
export async function eliminarAjusteSalario(salarioId: number, contratoId: number) {
  const contrato = await contratoExistente(contratoId)
  const indice = contrato.salarios.findIndex((s) => s.id === salarioId)
  if (indice < 0) throw new ErrorNegocio('El ajuste de salario no existe.')
  if (indice === 0) throw new ErrorNegocio('El salario inicial no se puede borrar; corrígelo editando el contrato.')
  const s = contrato.salarios[indice]!
  await exigirMesesAbiertos(contratoId, s.vigenteDesde, null)
  await enTransaccion(async () => {
    await borrarSalario(salarioId)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'eliminar_salario',
      entidad: 'contrato',
      entidadId: contratoId,
      detalle: { empleadoId: contrato.empleadoId, vigenteDesde: s.vigenteDesde, valor: s.valor },
    })
  })
}

export async function registrarRetiro(contratoId: number, retiro: DatosRetiro) {
  const contrato = await contratoExistente(contratoId)
  if (contrato.fechaRetiro) throw new ErrorNegocio('Este contrato ya tiene retiro registrado.')
  exigirSinErrores(validarRetiro(retiro, contrato))
  const novedadPosterior = (await novedadesDeContrato(contratoId)).find((n) => n.fechaFin > retiro.fecha)
  if (novedadPosterior)
    throw new ErrorNegocio(`Hay una novedad hasta el ${formatearFecha(novedadPosterior.fechaFin)}, después de la fecha de retiro. Ajústala primero.`)
  await exigirMesesAbiertos(contratoId, retiro.fecha, null)
  await enTransaccion(async () => {
    await fijarRetiro(contratoId, retiro)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'retiro',
      entidad: 'contrato',
      entidadId: contratoId,
      detalle: { empleadoId: contrato.empleadoId, fecha: retiro.fecha, motivo: retiro.motivo },
    })
  })
}

/** Deshace un retiro registrado por error: el contrato vuelve a quedar vigente. */
export async function anularRetiro(contratoId: number) {
  const contrato = await contratoExistente(contratoId)
  if (!contrato.fechaRetiro) throw new ErrorNegocio('Este contrato no tiene retiro registrado.')
  const otros = await contratosDeEmpleado(contrato.empleadoId)
  const cruce = contratoQueSeCruza({ fechaIngreso: contrato.fechaIngreso, fechaRetiro: null }, otros, contratoId)
  if (cruce) throw new ErrorNegocio(`No se puede anular: el empleado tiene un contrato posterior. ${mensajeCruce(cruce)}`)
  await exigirMesesAbiertos(null, contrato.fechaRetiro, null)
  await enTransaccion(async () => {
    await fijarRetiro(contratoId, null)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'anular_retiro',
      entidad: 'contrato',
      entidadId: contratoId,
      detalle: { empleadoId: contrato.empleadoId, fechaRetiroAnulada: contrato.fechaRetiro },
    })
  })
}

/** Borra un contrato creado por error, con sus salarios. */
export async function eliminarContrato(contratoId: number) {
  const contrato = await contratoExistente(contratoId)
  await exigirMesesAbiertos(contratoId, '1900-01-01', null)
  if ((await contarLiquidacionesDeContrato(contratoId)) || (await contarPagosDeContrato(contratoId)))
    throw new ErrorNegocio('El contrato tiene liquidaciones o pagos de prestaciones registrados: no se puede eliminar.')
  await enTransaccion(async () => {
    await borrarContrato(contratoId)
    await registrarAuditoria({
      modulo: 'contratacion',
      accion: 'eliminar',
      entidad: 'contrato',
      entidadId: contratoId,
      detalle: { empleadoId: contrato.empleadoId, fechaIngreso: contrato.fechaIngreso, cargo: contrato.cargo },
    })
  })
}

/** Avisos (no bloquean) de un salario según los parámetros del año en que rige. */
export async function revisarSalario(
  valor: number,
  vigenteDesde: string,
  contrato: Pick<Contrato, 'jornada' | 'modalidadCotizacion' | 'diasSemana'>,
): Promise<string[]> {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(vigenteDesde)) return []
  const anio = Number(vigenteDesde.slice(0, 4))
  const p = await obtenerParametros(anio)
  return avisosSalario(valor, contrato, p?.smmlv ?? null, anio)
}
