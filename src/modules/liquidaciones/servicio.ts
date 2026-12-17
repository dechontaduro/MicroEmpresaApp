import {
  calcularLiquidacion,
  CONCEPTOS_PAGO,
  ErrorNomina,
  GRUPOS_LIQUIDACION,
  type ConceptoPago,
  type GrupoLiquidacion,
  type NovedadNomina,
  type PagoPrestacion,
  type ParametrosNomina,
  type ResultadoLiquidacion,
} from '@/core/nomina-engine'
import { aplicarEditados, clavesDeLineas, totalesDeLineas, validarValorEditado, valoresEditados } from '@/core/nomina-engine/editados'
import { enTransaccion } from '@/core/db/transaccion'
import { ErrorNegocio, exigirSinErrores } from '@/core/utils/errores'
import { hoyIso, partesFecha, sumarDias } from '@/core/utils/fechas'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { obtenerContrato } from '@/modules/contratacion/repository'
import type { ContratoConSalarios } from '@/modules/contratacion/reglas'
import { obtenerEmpleado } from '@/modules/empleados/repository'
import { novedadesDeContrato } from '@/modules/novedades/repository'
import { obtenerParametros } from '@/modules/parametros/repository'
import {
  actualizarTotalesLiquidacion,
  actualizarValorLineaLiquidacion,
  borrarLiquidacion,
  borrarPago,
  borrarPagosDeLiquidacion,
  diasLaboradosEnNominas,
  insertarLiquidacion,
  insertarPago,
  lineasDeLiquidacion,
  liquidacionesDeContrato,
  marcarOficial,
  marcarReemplazada,
  obtenerLineaLiquidacion,
  obtenerLiquidacion,
  obtenerPago,
  oficialDelAnio,
  pagosParaDescontar,
  reemplazarCalculo,
  ultimaVersion,
  ultimoMesPagado,
} from './repository'
import type { Liquidacion, TipoLiquidacion } from './schema'

export const PRESTACIONES: GrupoLiquidacion[] = ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones']

/** Conceptos que se marcan por defecto en cada tipo. */
export const INCLUIR_POR_TIPO: Record<TipoLiquidacion, GrupoLiquidacion[]> = {
  anual: PRESTACIONES,
  parcial: PRESTACIONES,
  final_retiro: [...GRUPOS_LIQUIDACION],
}

export interface SolicitudLiquidacion {
  contratoId: number
  tipo: TipoLiquidacion
  desde: string
  hasta: string
  incluir: GrupoLiquidacion[]
  /** Desde cuándo se debe el salario. Sin ella, el día siguiente al último mes con nómina cerrada. */
  salarioDesde?: string | null
}

export interface Simulacion {
  resultado: ResultadoLiquidacion
  salarioDesde: string | null
  /** La oficial que se reemplazaría al guardar como oficial. */
  reemplaza: Liquidacion | null
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/

async function contratoExistente(id: number): Promise<ContratoConSalarios> {
  const c = await obtenerContrato(id)
  if (!c) throw new ErrorNegocio('El contrato no existe.')
  return c
}

const diaSiguienteAlMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number) as [number, number]
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`
}

/** Fecha desde la que se debe el salario: el día siguiente al último mes con nómina cerrada. */
export async function salarioDesdeSugerido(contratoId: number, desde: string): Promise<string> {
  const ultimo = await ultimoMesPagado(contratoId)
  const siguiente = ultimo ? diaSiguienteAlMes(ultimo) : desde
  return siguiente > desde ? siguiente : desde
}

/** Rango que se propone según el tipo de liquidación. */
export async function rangoSugerido(contratoId: number, tipo: TipoLiquidacion, anio = Number(hoyIso().slice(0, 4))): Promise<{ desde: string; hasta: string }> {
  const c = await contratoExistente(contratoId)
  const oficiales = (await liquidacionesDeContrato(contratoId)).filter((l) => l.estado === 'oficial')
  const despuesDeLaUltima = oficiales.length ? sumarDias(oficiales.map((l) => l.hasta).sort().at(-1)!, 1) : c.fechaIngreso
  const mayor = (...f: string[]) => f.sort().at(-1)!
  const menor = (...f: string[]) => f.sort()[0]!
  const retiro = c.fechaRetiro ?? '9999-12-31'

  if (tipo === 'anual') return { desde: mayor(`${anio}-01-01`, c.fechaIngreso), hasta: menor(`${anio}-12-31`, retiro) }
  if (tipo === 'final_retiro') {
    if (!c.fechaRetiro) throw new ErrorNegocio('Registra primero el retiro del contrato.')
    return { desde: menor(despuesDeLaUltima, c.fechaRetiro), hasta: c.fechaRetiro }
  }
  const hasta = menor(hoyIso(), retiro)
  return { desde: menor(mayor(despuesDeLaUltima, `${hasta.slice(0, 4)}-01-01`), hasta), hasta }
}

function validar(s: SolicitudLiquidacion) {
  exigirSinErrores([
    FECHA.test(s.desde) && FECHA.test(s.hasta) ? null : 'Indica las fechas del período.',
    s.hasta >= s.desde ? null : 'La fecha final es anterior a la inicial.',
    s.incluir.length ? null : 'Elige al menos un concepto para liquidar.',
    !s.salarioDesde || FECHA.test(s.salarioDesde) ? null : 'La fecha del salario pendiente no es válida.',
  ])
}

/** Calcula la liquidación sin guardarla. */
export async function simularLiquidacion(s: SolicitudLiquidacion): Promise<Simulacion> {
  validar(s)
  const c = await contratoExistente(s.contratoId)
  const hasta = c.fechaRetiro && c.fechaRetiro < s.hasta ? c.fechaRetiro : s.hasta
  const anio = Number(hasta.slice(0, 4))

  const parametros: Record<number, ParametrosNomina> = {}
  for (let a = partesFecha(s.desde).anio; a <= anio; a++) {
    const p = await obtenerParametros(a)
    if (!p) throw new ErrorNegocio(`Registra primero los parámetros de ${a} (salario mínimo, auxilio, porcentajes).`)
    parametros[a] = p
  }

  const reemplaza = await oficialDelAnio(c.id, anio)
  const [novedades, pagos, diasLaboradosPorMes] = await Promise.all([
    novedadesDeContrato(c.id),
    pagosParaDescontar(c.id, reemplaza?.id ?? null),
    diasLaboradosEnNominas(c.id),
  ])
  const conSalario = s.incluir.some((g) => g === 'salario' || g === 'auxilio_transporte' || g === 'seguridad_social')
  const salarioDesde = conSalario ? (s.salarioDesde ?? (await salarioDesdeSugerido(c.id, s.desde))) : null

  try {
    const resultado = calcularLiquidacion({
      contrato: c,
      desde: s.desde,
      hasta: s.hasta,
      parametros,
      novedades: novedades.map((n): NovedadNomina => ({ tipo: n.tipo, fechaInicio: n.fechaInicio, fechaFin: n.fechaFin, diasPrevios: n.diasPrevios ?? undefined })),
      diasLaboradosPorMes,
      pagos,
      incluir: s.incluir,
      salarioDesde,
    })
    return { resultado, salarioDesde, reemplaza }
  } catch (e) {
    if (e instanceof ErrorNomina)
      throw new ErrorNegocio(
        e.message.startsWith('Faltan los días trabajados') ? `${e.message.replace(/\.$/, '')}: genera la nómina de ese mes e indica los días, o liquida un período más corto.` : e.message,
      )
    throw e
  }
}

/**
 * Guarda la liquidación. Como oficial, reemplaza la oficial del mismo contrato
 * y año (que se conserva como "reemplazada", con la versión siguiente) y
 * registra como pagadas las prestaciones liquidadas.
 */
export async function guardarLiquidacion(
  s: SolicitudLiquidacion,
  estado: 'simulacion' | 'oficial',
  opciones: { usuarioId?: number | null; nota?: string | null; origen?: Liquidacion['origen'] } = {},
): Promise<number> {
  const { resultado, salarioDesde, reemplaza } = await simularLiquidacion(s)
  const c = await contratoExistente(s.contratoId)
  const e = await obtenerEmpleado(c.empleadoId)
  const anio = Number(resultado.hasta.slice(0, 4))

  return enTransaccion(async () => {
    let version: number | null = null
    if (estado === 'oficial') {
      if (reemplaza) {
        await borrarPagosDeLiquidacion(reemplaza.id)
        await marcarReemplazada(reemplaza.id)
      }
      version = (await ultimaVersion(c.id, anio)) + 1
    }
    const id = await insertarLiquidacion(
      {
        contratoId: c.id,
        tipo: s.tipo,
        salarioDesde,
        incluir: s.incluir,
        estado,
        version,
        origen: opciones.origen ?? 'sistema',
        nombre: `${e?.nombres ?? ''} ${e?.apellidos ?? ''}`.trim(),
        documento: e ? `${e.tipoDocumento} ${e.documento}` : '',
        cargo: c.cargo,
        nota: opciones.nota?.trim() || null,
        creadaPor: opciones.usuarioId ?? null,
      },
      resultado,
    )
    if (estado === 'oficial')
      for (const p of resultado.pagos)
        await insertarPago({ contratoId: c.id, concepto: p.concepto, desde: p.desde, hasta: p.hasta, valor: p.valor, dias: p.dias ?? null, fechaPago: null, origen: 'liquidacion', liquidacionId: id, nominaId: null, nota: null })
    await registrarAuditoria({
      modulo: 'liquidaciones',
      accion: estado === 'oficial' ? 'oficializar' : 'simular',
      entidad: 'liquidacion',
      entidadId: id,
      detalle: { contratoId: c.id, tipo: s.tipo, desde: resultado.desde, hasta: resultado.hasta, neto: resultado.totales.neto, version, reemplaza: reemplaza?.id ?? null },
    })
    return id
  })
}

// --- Valores editados a mano (casos excepcionales)

const PAGO_DE_CONCEPTO: Partial<Record<string, ConceptoPago>> = {
  cesantias: 'cesantias',
  intereses_cesantias: 'intereses_cesantias',
  prima: 'prima',
  vacaciones_compensadas: 'vacaciones',
}

/**
 * Prestaciones que quedan pagadas con una liquidación oficial, a partir de
 * sus líneas (así cuentan los valores editados a mano).
 */
export function pagosDeLineas(
  lineas: readonly { concepto: string; tipo: string; valor: number; dias?: number | null; desde?: string | null; hasta?: string | null }[],
): PagoPrestacion[] {
  const pagos: PagoPrestacion[] = []
  for (const l of lineas) {
    const concepto = PAGO_DE_CONCEPTO[l.concepto]
    if (l.tipo !== 'devengo' || !concepto || l.valor <= 0 || !l.desde || !l.hasta) continue
    pagos.push(concepto === 'vacaciones' ? { concepto, desde: l.desde, hasta: l.hasta, valor: l.valor, dias: l.dias ?? 0 } : { concepto, desde: l.desde, hasta: l.hasta, valor: l.valor })
  }
  return pagos
}

async function simulacionExistente(id: number): Promise<Liquidacion> {
  const l = await obtenerLiquidacion(id)
  if (!l) throw new ErrorNegocio('La liquidación no existe.')
  if (l.estado !== 'simulacion') throw new ErrorNegocio('Solo se pueden cambiar las simulaciones. Para corregir una oficial, vuelve a liquidar y guárdala como simulación.')
  return l
}

/**
 * Cambia a mano un valor calculado de una simulación o, con `valor` null,
 * vuelve al calculado. Los totales se rehacen con las líneas; queda en la actividad.
 */
export async function editarValorLiquidacion(lineaId: number, valor: number | null) {
  const linea = await obtenerLineaLiquidacion(lineaId)
  if (!linea) throw new ErrorNegocio('El valor no existe.')
  const l = await simulacionExistente(linea.liquidacionId)
  if (valor !== null) {
    const error = validarValorEditado(valor)
    if (error) throw new ErrorNegocio(error)
  }
  const calculado = linea.valorCalculado ?? linea.valor
  const nuevo = valor ?? calculado
  if (nuevo === linea.valor) return
  const valorCalculado = nuevo === calculado ? null : calculado
  const t = totalesDeLineas((await lineasDeLiquidacion(l.id)).map((x) => (x.id === lineaId ? { ...x, valor: nuevo } : x)))
  await enTransaccion(async () => {
    await actualizarValorLineaLiquidacion(lineaId, nuevo, valorCalculado)
    await actualizarTotalesLiquidacion(l.id, { devengado: t.devengado, deducciones: t.deducciones, neto: t.neto, aportesEmpleador: t.aportesEmpleador })
    await registrarAuditoria({
      modulo: 'liquidaciones',
      accion: valorCalculado === null ? 'restaurar_valor' : 'editar_valor',
      entidad: 'liquidacion',
      entidadId: l.id,
      detalle: { contratoId: l.contratoId, empleado: l.nombre, concepto: linea.concepto, periodo: linea.periodo, tipo: linea.tipo, calculado, anterior: linea.valor, nuevo },
    })
  })
}

/**
 * Convierte una simulación guardada en la liquidación oficial, con sus
 * valores editados. Antes la recalcula: si los datos cambiaron desde que se
 * guardó, la actualiza (conservando lo editado) y pide revisarla.
 */
export async function oficializarSimulacion(id: number): Promise<void> {
  const l = await simulacionExistente(id)
  const { resultado, reemplaza } = await simularLiquidacion({
    contratoId: l.contratoId,
    tipo: l.tipo,
    desde: l.desde,
    hasta: l.hasta,
    incluir: l.incluir,
    salarioDesde: l.salarioDesde,
  })
  const guardadas = await lineasDeLiquidacion(id)
  const firma = (lineas: readonly { tipo: string; concepto: string; periodo?: string | null; valor: number; valorCalculado?: number | null }[]) =>
    clavesDeLineas(lineas)
      .map((k, i) => `${k}=${lineas[i]!.valorCalculado ?? lineas[i]!.valor}`)
      .join(';')
  const antes = firma(guardadas)
  const ahora = firma(resultado.lineas)

  const lineas = resultado.lineas as (ResultadoLiquidacion['lineas'][number] & { valorCalculado?: number | null })[]
  const { aplicados, descartados } = aplicarEditados(lineas, valoresEditados(guardadas))
  if (descartados.length)
    resultado.avisos.push(`${descartados.length === 1 ? 'Un valor editado a mano ya no aplica' : `${descartados.length} valores editados a mano ya no aplican`} con el nuevo cálculo y se descartó.`)
  const t = totalesDeLineas(lineas)
  resultado.totales = { devengado: t.devengado, deducciones: t.deducciones, neto: t.neto, aportesEmpleador: t.aportesEmpleador }

  if (antes !== ahora) {
    await enTransaccion(() => reemplazarCalculo(id, resultado))
    throw new ErrorNegocio('Los datos cambiaron desde que se guardó la simulación (novedades, salarios o pagos). Ya se recalculó conservando los valores editados: revísala y vuelve a oficializarla.')
  }

  await enTransaccion(async () => {
    if (reemplaza) {
      await borrarPagosDeLiquidacion(reemplaza.id)
      await marcarReemplazada(reemplaza.id)
    }
    const version = (await ultimaVersion(l.contratoId, l.anio)) + 1
    await marcarOficial(id, version)
    for (const p of pagosDeLineas(lineas))
      await insertarPago({ contratoId: l.contratoId, concepto: p.concepto, desde: p.desde, hasta: p.hasta, valor: p.valor, dias: p.dias ?? null, fechaPago: null, origen: 'liquidacion', liquidacionId: id, nominaId: null, nota: null })
    await registrarAuditoria({
      modulo: 'liquidaciones',
      accion: 'oficializar',
      entidad: 'liquidacion',
      entidadId: id,
      detalle: { contratoId: l.contratoId, tipo: l.tipo, desde: l.desde, hasta: l.hasta, neto: t.neto, version, reemplaza: reemplaza?.id ?? null, valoresEditados: aplicados },
    })
  })
}

/** Solo las simulaciones se borran: las oficiales se conservan. */
export async function eliminarLiquidacion(id: number) {
  const l = await obtenerLiquidacion(id)
  if (!l) throw new ErrorNegocio('La liquidación no existe.')
  if (l.estado !== 'simulacion') throw new ErrorNegocio('Las liquidaciones oficiales no se borran: vuelve a liquidar para crear una nueva versión.')
  await enTransaccion(async () => {
    await borrarLiquidacion(id)
    await registrarAuditoria({ modulo: 'liquidaciones', accion: 'eliminar', entidad: 'liquidacion', entidadId: id, detalle: { contratoId: l.contratoId, desde: l.desde, hasta: l.hasta } })
  })
}

// --- Pagos registrados a mano (p. ej. la prima de junio o vacaciones compensadas)

export interface DatosPago {
  contratoId: number
  concepto: ConceptoPago
  desde: string
  hasta: string
  valor: number
  dias: number | null
  fechaPago: string | null
  nota: string | null
}

export async function registrarPago(d: DatosPago): Promise<number> {
  const c = await contratoExistente(d.contratoId)
  exigirSinErrores([
    CONCEPTOS_PAGO.includes(d.concepto) ? null : 'Elige el concepto pagado.',
    FECHA.test(d.desde) && FECHA.test(d.hasta) ? null : 'Indica el período que cubre el pago.',
    d.hasta >= d.desde ? null : 'La fecha final es anterior a la inicial.',
    d.desde >= c.fechaIngreso && (!c.fechaRetiro || d.hasta <= c.fechaRetiro) ? null : 'El período debe estar dentro del contrato.',
    Number.isInteger(d.valor) && d.valor > 0 ? null : 'El valor debe ser mayor que cero.',
    d.concepto !== 'vacaciones' || (d.dias !== null && d.dias > 0) ? null : 'Indica los días de vacaciones pagados.',
    !d.fechaPago || FECHA.test(d.fechaPago) ? null : 'La fecha de pago no es válida.',
  ])
  return enTransaccion(async () => {
    const id = await insertarPago({ ...d, dias: d.concepto === 'vacaciones' ? d.dias : null, nota: d.nota?.trim() || null, origen: 'manual', liquidacionId: null, nominaId: null })
    await registrarAuditoria({ modulo: 'liquidaciones', accion: 'registrar_pago', entidad: 'contrato', entidadId: c.id, detalle: { pagoId: id, concepto: d.concepto, desde: d.desde, hasta: d.hasta, valor: d.valor } })
    return id
  })
}

export async function eliminarPago(id: number) {
  const p = await obtenerPago(id)
  if (!p) throw new ErrorNegocio('El pago no existe.')
  if (p.origen === 'liquidacion') throw new ErrorNegocio('Este pago lo registró una liquidación oficial: se quita al volver a liquidar.')
  if (p.origen === 'nomina') throw new ErrorNegocio('Esta prima se pagó con una nómina: se quita al reabrir esa nómina.')
  await enTransaccion(async () => {
    await borrarPago(id)
    await registrarAuditoria({ modulo: 'liquidaciones', accion: 'eliminar_pago', entidad: 'contrato', entidadId: p.contratoId, detalle: { pagoId: id, concepto: p.concepto, valor: p.valor } })
  })
}

// --- Prima pagada con la nómina de junio o diciembre

/** Semestre que se paga con la nómina de junio (1.er semestre) o de diciembre (2.º), recortado a las fechas del contrato. */
export function rangoPrimaSemestre(
  c: Pick<ContratoConSalarios, 'fechaIngreso' | 'fechaRetiro'>,
  anio: number,
  mes: number,
): { desde: string; hasta: string } | null {
  if (mes !== 6 && mes !== 12) return null
  const inicio = mes === 6 ? `${anio}-01-01` : `${anio}-07-01`
  const fin = mes === 6 ? `${anio}-06-30` : `${anio}-12-31`
  const desde = c.fechaIngreso > inicio ? c.fechaIngreso : inicio
  const hasta = c.fechaRetiro && c.fechaRetiro < fin ? c.fechaRetiro : fin
  return desde <= hasta ? { desde, hasta } : null
}

export interface PrimaNomina {
  valor: number
  dias: number
  base: number
  explicacion: string
  desde: string
  hasta: string
  /** Lo que ya se había pagado del semestre y se descontó. */
  yaPagado: number
  avisos: string[]
}

/**
 * Prima del semestre para pagarla con la nómina de junio o diciembre: lo
 * causado menos lo que ya se pagó (liquidaciones y pagos registrados).
 * `diasDelMes` son los días de la jornada por días del mes de la nómina, que
 * aún no están guardados. Lanza ErrorNomina si faltan datos (p. ej. días de
 * un mes anterior sin nómina).
 */
export async function primaParaNomina(
  c: ContratoConSalarios,
  anio: number,
  mes: number,
  parametros: ParametrosNomina,
  diasDelMes: number | null,
): Promise<PrimaNomina | null> {
  const rango = rangoPrimaSemestre(c, anio, mes)
  if (!rango) return null
  const [novedades, pagos, dias] = await Promise.all([novedadesDeContrato(c.id), pagosParaDescontar(c.id, null), diasLaboradosEnNominas(c.id)])
  if (diasDelMes !== null) dias[`${anio}-${String(mes).padStart(2, '0')}`] = diasDelMes
  const r = calcularLiquidacion({
    contrato: c,
    desde: rango.desde,
    hasta: rango.hasta,
    parametros: { [anio]: parametros },
    novedades: novedades.map((n): NovedadNomina => ({ tipo: n.tipo, fechaInicio: n.fechaInicio, fechaFin: n.fechaFin, diasPrevios: n.diasPrevios ?? undefined })),
    diasLaboradosPorMes: dias,
    pagos,
    incluir: ['prima'],
    salarioDesde: null,
  })
  const linea = r.lineas.find((l) => l.concepto === 'prima')
  if (!linea) return null
  return { valor: linea.valor, dias: linea.dias ?? 0, base: linea.base ?? 0, explicacion: linea.explicacion, ...rango, yaPagado: linea.descontado ?? 0, avisos: r.avisos }
}
