import { calcularNominaMes, ErrorNomina, alPeso, type LineaNomina, type NovedadNomina, type ResultadoNomina } from '@/core/nomina-engine'
import { aplicarEditados, totalesDeLineas, validarValorEditado, valoresEditados } from '@/core/nomina-engine/editados'
import { primerDiaMes, ultimoDiaMes } from '@/core/nomina-engine/dias'
import { enTransaccion } from '@/core/db/transaccion'
import { ErrorNegocio } from '@/core/utils/errores'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { todosLosContratos } from '@/modules/contratacion/repository'
import type { ContratoConSalarios } from '@/modules/contratacion/reglas'
import { listarEmpleados } from '@/modules/empleados/repository'
import { novedadesEntre } from '@/modules/novedades/repository'
import { obtenerEmpresa, obtenerParametros } from '@/modules/parametros/repository'
import { nombreMes } from './cierres'
import { formatearPesos } from '@/core/utils/dinero'
import { formatearFecha } from '@/core/utils/fechas'
import { borrarPagosDeNomina, fijarFechaPagosDeNomina, insertarPago } from '@/modules/liquidaciones/repository'
import { primaParaNomina, type PrimaNomina } from '@/modules/liquidaciones/servicio'
import {
  actualizarPagos,
  actualizarTotalesEmpleado,
  actualizarValorLinea,
  borrarEmpleadosDeNomina,
  borrarNomina,
  buscarNominaMes,
  empleadosDeNomina,
  fijarEstado,
  insertarEmpleadoNomina,
  insertarNomina,
  lineasDeEmpleados,
  marcarCalculada,
  obtenerLineaNomina,
  obtenerNomina,
  type FilaEmpleadoNomina,
} from './repository'
import type { Nomina, NominaEmpleado } from './schema'

export interface PrimeraQuincena {
  /** Total que se paga el 15. */
  pago: number
  /** Parte del pago que es auxilio de transporte; el resto es salario. */
  auxilio: number
}

/**
 * Primera quincena: la mitad del salario del mes y, si la empresa lo reparte,
 * la mitad del auxilio de transporte (sin pasar del neto). La segunda paga el
 * resto, con las novedades y las deducciones. Si el contrato empieza después
 * del 15, todo se paga en la segunda.
 */
export function calcularPrimeraQuincena(r: ResultadoNomina, auxilioEnPrimera = true): PrimeraQuincena {
  return primeraDesdeLineas(r.lineas, r.totales.neto, r.desde, auxilioEnPrimera)
}

/** Igual que calcularPrimeraQuincena, a partir de las líneas guardadas (p. ej. con valores editados). */
export function primeraDesdeLineas(
  lineas: readonly { tipo: string; concepto: string; valor: number }[],
  neto: number,
  desde: string,
  auxilioEnPrimera = true,
): PrimeraQuincena {
  if (Number(desde.slice(8, 10)) > 15) return { pago: 0, auxilio: 0 }
  const valor = (concepto: string) => lineas.filter((l) => l.tipo === 'devengo' && l.concepto === concepto).reduce((s, l) => s + l.valor, 0)
  // Se redondea el total (no cada mitad) para no pagar un peso de más.
  const auxilioMes = auxilioEnPrimera ? valor('auxilio_transporte') : 0
  const pago = Math.max(0, Math.min(neto, alPeso((valor('salario') + auxilioMes) / 2)))
  return { pago, auxilio: Math.min(alPeso(auxilioMes / 2), pago) }
}

/** Fechas de pago que se proponen: el 15 y el último día del mes. */
export function fechasPagoSugeridas(anio: number, mes: number): { primera: string; segunda: string } {
  return { primera: `${anio}-${String(mes).padStart(2, '0')}-15`, segunda: ultimoDiaMes(anio, mes) }
}

/** Fecha de pago de una quincena; las nóminas sin fecha guardada usan la sugerida. */
export function fechaPago(n: Pick<Nomina, 'anio' | 'mes' | 'fechaPagoPrimera' | 'fechaPagoSegunda'>, quincena: Quincena): string {
  const sugeridas = fechasPagoSugeridas(n.anio, n.mes)
  return quincena === 'primera' ? (n.fechaPagoPrimera ?? sugeridas.primera) : (n.fechaPagoSegunda ?? sugeridas.segunda)
}

export type Quincena = 'primera' | 'segunda'

/**
 * Lo que se le paga a un empleado en una quincena. Quien cobra por mes recibe
 * todo en la segunda (el pago de fin de mes).
 */
export function montoQuincena(f: Pick<NominaEmpleado, 'periodicidadPago' | 'neto' | 'pagoPrimeraQuincena' | 'error'>, quincena: Quincena): number {
  if (f.error) return 0
  if (f.periodicidadPago === 'mensual') return quincena === 'primera' ? 0 : f.neto
  return quincena === 'primera' ? f.pagoPrimeraQuincena : f.neto - f.pagoPrimeraQuincena
}

/**
 * Calcula todos los contratos vigentes en el mes con los datos actuales.
 * Con `primeraFija` (la primera quincena ya se pagó) se conserva lo pagado
 * a cada empleado en vez de volver a calcularlo.
 */
async function calcularMes(
  anio: number,
  mes: number,
  diasLaborados: Map<number, number | null>,
  primeraFija: Map<number, PrimeraQuincena> | null = null,
  incluyePrima = false,
): Promise<FilaEmpleadoNomina[]> {
  const parametros = await obtenerParametros(anio)
  const auxilioEnPrimera = (await obtenerEmpresa())?.auxilioPrimeraQuincena ?? true
  if (!parametros) throw new ErrorNegocio(`Registra primero los parámetros de ${anio} (salario mínimo, auxilio, porcentajes).`)

  const inicio = primerDiaMes(anio, mes)
  const fin = ultimoDiaMes(anio, mes)
  const [contratos, empleados, novedades] = await Promise.all([todosLosContratos(), listarEmpleados(), novedadesEntre(inicio, fin)])
  const vigentes = contratos.filter((c: ContratoConSalarios) => c.fechaIngreso <= fin && (!c.fechaRetiro || c.fechaRetiro >= inicio))

  return Promise.all(vigentes.map(async (c) => {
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
      auxilioPrimeraQuincena: 0,
      prima: null,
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
      if (r && c.periodicidadPago === 'quincenal') {
        const primera = primeraFija ? (primeraFija.get(c.id) ?? { pago: 0, auxilio: 0 }) : calcularPrimeraQuincena(r, auxilioEnPrimera)
        fila.pagoPrimeraQuincena = primera.pago
        fila.auxilioPrimeraQuincena = primera.auxilio
        if (fila.pagoPrimeraQuincena > r.totales.neto)
          r.avisos.push(`Lo pagado en la primera quincena (${formatearPesos(fila.pagoPrimeraQuincena)}) supera el neto del mes: la segunda quincena queda en negativo.`)
      }
      // La prima va después de calcular la primera quincena: se paga en la segunda (o con el pago mensual).
      if (r && incluyePrima) {
        try {
          const prima = await primaParaNomina(c, anio, mes, parametros, dias)
          if (prima) {
            r.avisos.push(...prima.avisos)
            if (prima.valor) {
              agregarPrima(r, prima)
              fila.prima = { valor: prima.valor, desde: prima.desde, hasta: prima.hasta }
            } else if (prima.yaPagado) {
              r.avisos.push(`La prima del semestre ya estaba pagada (${formatearPesos(prima.yaPagado)}): no se incluye en esta nómina.`)
            }
          }
        } catch (e) {
          if (!(e instanceof ErrorNomina)) throw e
          r.avisos.push(`No se incluyó la prima: ${e.message}`)
        }
      }
    } catch (e) {
      if (!(e instanceof ErrorNomina)) throw e
      fila.error = e.message
    }
    return fila
  }))
}

/**
 * Suma la prima al pago del mes como un devengo más. No es salario: no entra
 * en el IBC ni cambia los aportes ni las provisiones (art. 307 C.S.T.).
 */
function agregarPrima(r: ResultadoNomina, prima: PrimaNomina) {
  let i = r.lineas.length
  while (i > 0 && r.lineas[i - 1]!.tipo !== 'devengo') i--
  r.lineas.splice(i, 0, {
    concepto: 'prima',
    tipo: 'devengo',
    valor: prima.valor,
    dias: prima.dias,
    base: prima.base,
    explicacion: `Prima del ${formatearFecha(prima.desde)} al ${formatearFecha(prima.hasta)}: ${prima.explicacion}. No es salario: no tiene aportes.`,
  })
  r.totales.devengado += prima.valor
  r.totales.neto += prima.valor
}

/**
 * Pasa al cálculo nuevo los valores que el usuario había editado a mano y
 * rehace los totales (y la primera quincena, si aún no se pagó).
 */
function conservarEditados(f: FilaEmpleadoNomina, editados: Map<string, number> | undefined, recalcularPrimera: boolean, auxilioEnPrimera: boolean) {
  const r = f.resultado
  if (!r || !editados?.size) return
  const lineas = r.lineas as (LineaNomina & { valorCalculado?: number | null })[]
  const { aplicados, descartados } = aplicarEditados(lineas, editados)
  if (descartados.length)
    r.avisos.push(`${descartados.length === 1 ? 'Un valor editado a mano ya no aplica' : `${descartados.length} valores editados a mano ya no aplican`} con el nuevo cálculo y se descartó.`)
  if (!aplicados) return
  const t = totalesDeLineas(lineas)
  r.totales = { ...t, costoTotal: t.devengado + t.aportesEmpleador + t.provisiones }
  const prima = lineas.find((l) => l.tipo === 'devengo' && l.concepto === 'prima')
  if (f.prima && prima) f.prima.valor = prima.valor
  if (recalcularPrimera && f.periodicidadPago === 'quincenal') {
    const p = primeraDesdeLineas(lineas, t.neto, r.desde, auxilioEnPrimera)
    f.pagoPrimeraQuincena = p.pago
    f.auxilioPrimeraQuincena = p.auxilio
  }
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
  // En junio y diciembre se propone pagar la prima del semestre con la nómina.
  const incluyePrima = mes === 6 || mes === 12
  const filas = await calcularMes(anio, mes, new Map(), null, incluyePrima)
  if (!filas.length) throw new ErrorNegocio(`No hay contratos vigentes en ${nombreMes(anio, mes)}.`)
  return enTransaccion(async () => {
    const id = await insertarNomina(anio, mes, origen, fechasPagoSugeridas(anio, mes), incluyePrima)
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
  const primeraFija = n.primeraPagada ? new Map(previos.map((p) => [p.contratoId, { pago: p.pagoPrimeraQuincena, auxilio: p.auxilioPrimeraQuincena }])) : null
  // Los valores editados a mano se conservan al volver a calcular.
  const lineasPrevias = await lineasDeEmpleados(previos.map((p) => p.id))
  const editados = new Map(previos.map((p) => [p.contratoId, valoresEditados(lineasPrevias.filter((l) => l.nominaEmpleadoId === p.id))]))
  const filas = await calcularMes(n.anio, n.mes, dias, primeraFija, n.incluyePrima)
  if ([...editados.values()].some((m) => m.size)) {
    const auxilioEnPrimera = (await obtenerEmpresa())?.auxilioPrimeraQuincena ?? true
    for (const f of filas) conservarEditados(f, editados.get(f.contratoId), !primeraFija, auxilioEnPrimera)
  }
  await enTransaccion(() => guardarCalculo(id, filas))
  return filas
}

/** Incluye (o quita) la prima del semestre en la nómina de junio o diciembre y la recalcula. */
export async function incluirPrima(id: number, incluir: boolean) {
  const n = await nominaEnBorrador(id)
  if (n.mes !== 6 && n.mes !== 12) throw new ErrorNegocio('La prima se paga con la nómina de junio o de diciembre.')
  if (n.incluyePrima === incluir) return
  await actualizarPagos(id, { incluyePrima: incluir })
  const filas = await recalcularNomina(id)
  await registrarAuditoria({
    modulo: 'nomina',
    accion: 'editar',
    entidad: 'nomina',
    entidadId: claveAuditoria(n),
    detalle: { nominaId: id, incluyePrima: incluir, totalPrima: filas.reduce((s, f) => s + (f.prima?.valor ?? 0), 0) },
  })
}

/**
 * Marca (o desmarca) la primera quincena como pagada. Marcada, su valor queda
 * fijo: si luego cambian las novedades, la diferencia se ajusta en la segunda.
 */
export async function marcarPrimeraPagada(id: number, pagada: boolean) {
  const n = await nominaEnBorrador(id)
  if (n.primeraPagada === pagada) return
  const filas = await empleadosDeNomina(id)
  if (pagada && filas.some((f) => f.error)) throw new ErrorNegocio('Hay empleados con datos por completar: corrígelos y recalcula antes de marcar la quincena como pagada.')
  await enTransaccion(async () => {
    await actualizarPagos(id, { primeraPagada: pagada })
    await registrarAuditoria({
      modulo: 'nomina',
      accion: 'editar',
      entidad: 'nomina',
      entidadId: claveAuditoria(n),
      detalle: { nominaId: id, primeraQuincenaPagada: pagada, total: filas.reduce((s, f) => s + f.pagoPrimeraQuincena, 0) },
    })
  })
}

/** Cambia la fecha de pago que se imprime en los recibos (también con la nómina cerrada: no altera el cálculo). */
export async function cambiarFechaPago(id: number, quincena: Quincena, fecha: string) {
  const n = await obtenerNomina(id)
  if (!n) throw new ErrorNegocio('La nómina no existe.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new ErrorNegocio('Indica una fecha de pago válida.')
  const anterior = fechaPago(n, quincena)
  if (anterior === fecha) return
  await enTransaccion(async () => {
    await actualizarPagos(id, quincena === 'primera' ? { fechaPagoPrimera: fecha } : { fechaPagoSegunda: fecha })
    if (quincena === 'segunda') await fijarFechaPagosDeNomina(id, fecha)
    await registrarAuditoria({ modulo: 'nomina', accion: 'editar', entidad: 'nomina', entidadId: claveAuditoria(n), detalle: { nominaId: id, quincena, fechaPago: fecha, anterior } })
  })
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
    // La prima queda registrada como pagada: las liquidaciones del semestre la descuentan.
    for (const f of filas)
      if (f.prima && f.prima.valor > 0)
        await insertarPago({
          contratoId: f.contratoId,
          concepto: 'prima',
          desde: f.prima.desde,
          hasta: f.prima.hasta,
          valor: f.prima.valor,
          dias: null,
          fechaPago: fechaPago(n, 'segunda'),
          origen: 'nomina',
          liquidacionId: null,
          nominaId: id,
          nota: `Nómina de ${nombreMes(n.anio, n.mes)}`,
        })
    await registrarAuditoria({
      modulo: 'nomina',
      accion: 'cerrar',
      entidad: 'nomina',
      entidadId: claveAuditoria(n),
      detalle: { nominaId: id, neto: filas.reduce((s, f) => s + (f.resultado?.totales.neto ?? 0), 0) },
    })
  })
}

/**
 * Cambia a mano un valor calculado de la nómina (caso excepcional) o, con
 * `valor` null, vuelve al calculado. Solo en borrador. Los totales del
 * empleado se rehacen con las líneas; queda en la actividad.
 */
export async function editarValorNomina(lineaId: number, valor: number | null) {
  const datos = await obtenerLineaNomina(lineaId)
  if (!datos) throw new ErrorNegocio('El valor no existe.')
  const { linea, fila } = datos
  const n = await nominaEnBorrador(fila.nominaId)
  if (valor !== null) {
    const error = validarValorEditado(valor)
    if (error) throw new ErrorNegocio(error)
  }
  const calculado = linea.valorCalculado ?? linea.valor
  const nuevo = valor ?? calculado
  if (nuevo === linea.valor) return
  const valorCalculado = nuevo === calculado ? null : calculado

  const lineas = (await lineasDeEmpleados([fila.id])).map((l) => (l.id === lineaId ? { ...l, valor: nuevo, valorCalculado } : l))
  const t = totalesDeLineas(lineas)
  let primera: PrimeraQuincena = { pago: fila.pagoPrimeraQuincena, auxilio: fila.auxilioPrimeraQuincena }
  if (!n.primeraPagada && fila.periodicidadPago === 'quincenal' && fila.desde)
    primera = primeraDesdeLineas(lineas, t.neto, fila.desde, (await obtenerEmpresa())?.auxilioPrimeraQuincena ?? true)

  await enTransaccion(async () => {
    await actualizarValorLinea(lineaId, nuevo, valorCalculado)
    await actualizarTotalesEmpleado(fila.id, {
      devengado: t.devengado,
      deducciones: t.deducciones,
      neto: t.neto,
      aportesEmpleador: t.aportesEmpleador,
      provisiones: t.provisiones,
      pagoPrimeraQuincena: primera.pago,
      auxilioPrimeraQuincena: primera.auxilio,
    })
    await registrarAuditoria({
      modulo: 'nomina',
      accion: valorCalculado === null ? 'restaurar_valor' : 'editar_valor',
      entidad: 'nomina',
      entidadId: claveAuditoria(n),
      detalle: { nominaId: n.id, contratoId: fila.contratoId, empleado: fila.nombre, concepto: linea.concepto, tipo: linea.tipo, calculado, anterior: linea.valor, nuevo },
    })
  })
}

export async function reabrirNomina(id: number) {
  const n = await obtenerNomina(id)
  if (!n) throw new ErrorNegocio('La nómina no existe.')
  if (n.estado !== 'cerrada') throw new ErrorNegocio('La nómina no está cerrada.')
  await enTransaccion(async () => {
    await fijarEstado(id, 'borrador', null)
    await borrarPagosDeNomina(id)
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
