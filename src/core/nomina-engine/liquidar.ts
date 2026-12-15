/**
 * Liquidación de un contrato entre dos fechas. Un solo cálculo sirve para la
 * liquidación anual, la parcial (simulación) y la final por retiro: cambian el
 * rango y los conceptos incluidos.
 *
 * - Cesantías e intereses se calculan por año calendario.
 * - La prima, por semestre.
 * - Las vacaciones, sobre todo el rango, descontando lo disfrutado o pagado.
 * - El salario pendiente (con auxilio y seguridad social) reutiliza la nómina
 *   del mes, recortada a los días que faltan por pagar.
 * A cada prestación se le resta lo ya pagado en el mismo período.
 */
import { formatearPesos } from '@/core/utils/dinero'
import { diasDelMes, partesFecha, sumarDias } from '@/core/utils/fechas'
import { calcularNominaMes, alPeso, ErrorNomina } from './calcular'
import { fechasEntre, pesoDia, primerDiaMes, ultimoDiaMes } from './dias'
import { LIMITES, REGLAS_POR_DEFECTO, type ReglasCalculo } from './reglas'
import type { Concepto, ContratoNomina, NovedadNomina, ParametrosNomina, SalarioNomina } from './tipos'

/** Grupos de conceptos que el usuario puede incluir o excluir. */
export const GRUPOS_LIQUIDACION = [
  'salario',
  'auxilio_transporte',
  'seguridad_social',
  'cesantias',
  'intereses_cesantias',
  'prima',
  'vacaciones',
] as const
export type GrupoLiquidacion = (typeof GRUPOS_LIQUIDACION)[number]

/** Prestaciones que se registran como pagadas al oficializar una liquidación. */
export const CONCEPTOS_PAGO = ['prima', 'cesantias', 'intereses_cesantias', 'vacaciones'] as const
export type ConceptoPago = (typeof CONCEPTOS_PAGO)[number]

/** Un pago de prestaciones ya hecho (de una liquidación anterior o registrado a mano). */
export interface PagoPrestacion {
  concepto: ConceptoPago
  desde: string
  hasta: string
  valor: number
  /** Solo vacaciones: días pagados (compensados). */
  dias?: number | null
}

export interface EntradaLiquidacion {
  contrato: ContratoNomina
  desde: string
  hasta: string
  /** Parámetros de cada año del rango. */
  parametros: Record<number, ParametrosNomina>
  novedades?: NovedadNomina[]
  /** Jornada por días: días trabajados por mes, con clave `AAAA-MM`. */
  diasLaboradosPorMes?: Record<string, number>
  /** Pagos ya hechos que se descuentan. */
  pagos?: PagoPrestacion[]
  /** Grupos a liquidar. */
  incluir: readonly GrupoLiquidacion[]
  /**
   * Desde qué fecha se debe el salario (lo anterior ya se pagó en nómina).
   * Sin ella, el salario pendiente empieza en `desde`.
   */
  salarioDesde?: string | null
}

export type ConceptoLiquidacion = Concepto | 'vacaciones_compensadas'

export interface LineaLiquidacion {
  concepto: ConceptoLiquidacion
  tipo: 'devengo' | 'deduccion' | 'aporte_empleador'
  valor: number
  dias?: number
  base?: number
  /** Período al que corresponde (p. ej. "1.er semestre 2025"). */
  periodo?: string
  desde?: string
  hasta?: string
  /** Lo ya pagado que se descontó. */
  descontado?: number
  explicacion: string
}

export interface ResultadoLiquidacion {
  desde: string
  hasta: string
  /** Días del rango (año de 360), sin licencias no remuneradas. */
  dias: number
  diasVacacionesPendientes: number
  lineas: LineaLiquidacion[]
  totales: { devengado: number; deducciones: number; neto: number; aportesEmpleador: number }
  /** Lo que queda pagado si la liquidación se oficializa. */
  pagos: PagoPrestacion[]
  avisos: string[]
}

const pesos = (v: number) => formatearPesos(Math.round(v))
const fmtDias = (d: number) => `${d.toLocaleString('es-CO', { maximumFractionDigits: 2 })} ${d === 1 ? 'día' : 'días'}`
const redondear2 = (x: number) => Math.round(x * 100) / 100

function salarioEnFecha(salarios: SalarioNomina[], fecha: string): SalarioNomina | null {
  let elegido: SalarioNomina | null = null
  for (const s of salarios) if (s.vigenteDesde <= fecha && (!elegido || s.vigenteDesde > elegido.vigenteDesde)) elegido = s
  return elegido
}
const valorDia = (s: SalarioNomina) => (s.tipoSalario === 'diario' ? s.valor : s.valor / 30)
const mensual = (s: SalarioNomina) => (s.tipoSalario === 'diario' ? s.valor * 30 : s.valor)
const claveMes = (fecha: string) => fecha.slice(0, 7)
const NOMBRE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** La misma fecha N meses antes (el 31 de diciembre menos 3 meses es el 30 de septiembre). */
function restarMeses(fecha: string, n: number): string {
  const { anio, mes, dia } = partesFecha(fecha)
  const total = anio * 12 + (mes - 1) - n
  const a = Math.floor(total / 12)
  const m = (total % 12) + 1
  return `${a}-${String(m).padStart(2, '0')}-${String(Math.min(dia, diasDelMes(a, m))).padStart(2, '0')}`
}

interface Tramo {
  desde: string
  hasta: string
  periodo: string
}

/** Parte el rango en años o semestres calendario. */
function partir(desde: string, hasta: string, porSemestre: boolean): Tramo[] {
  const tramos: Tramo[] = []
  let inicio = desde
  while (inicio <= hasta) {
    const { anio, mes } = partesFecha(inicio)
    const primerSemestre = mes <= 6
    const fin = porSemestre && primerSemestre ? `${anio}-06-30` : `${anio}-12-31`
    const hastaTramo = fin < hasta ? fin : hasta
    tramos.push({
      desde: inicio,
      hasta: hastaTramo,
      periodo: porSemestre ? `${primerSemestre ? '1.er' : '2.º'} semestre ${anio}` : `año ${anio}`,
    })
    inicio = sumarDias(hastaTramo, 1)
  }
  return tramos
}

/**
 * Liquida el contrato. Lanza ErrorNomina si faltan datos (parámetros de un año,
 * días trabajados de la jornada por días, salario vigente).
 */
export function calcularLiquidacion(entrada: EntradaLiquidacion, reglas: ReglasCalculo = REGLAS_POR_DEFECTO): ResultadoLiquidacion {
  const { contrato } = entrada
  const novedades = entrada.novedades ?? []
  const pagos = entrada.pagos ?? []
  const incluye = (g: GrupoLiquidacion) => entrada.incluir.includes(g)
  const avisos: string[] = []
  const porDias = contrato.jornada === 'por_dias'

  if (entrada.hasta < entrada.desde) throw new ErrorNomina('La fecha final es anterior a la inicial.')
  const desde = entrada.desde > contrato.fechaIngreso ? entrada.desde : contrato.fechaIngreso
  const retiro = contrato.fechaRetiro ?? '9999-12-31'
  const hasta = entrada.hasta < retiro ? entrada.hasta : retiro
  if (desde > hasta) throw new ErrorNomina('El contrato no estuvo vigente en el rango elegido.')
  if (desde !== entrada.desde) avisos.push('El rango empieza antes del ingreso: se liquida desde la fecha de ingreso.')
  if (hasta !== entrada.hasta) avisos.push('El rango termina después del retiro: se liquida hasta la fecha de retiro.')

  const parametros = (anio: number) => {
    const p = entrada.parametros[anio]
    if (!p) throw new ErrorNomina(`Faltan los parámetros del año ${anio}.`)
    return p
  }
  for (let a = partesFecha(desde).anio; a <= partesFecha(hasta).anio; a++) parametros(a)

  const novedadEn = (fecha: string) => novedades.find((n) => n.fechaInicio <= fecha && fecha <= n.fechaFin)

  // Días con peso de nómina, de un mes, dentro del contrato (para prorratear la jornada por días).
  const pesoMesContrato = new Map<string, number>()
  const pesoMes = (mes: string) => {
    if (!pesoMesContrato.has(mes)) {
      const [a, m] = mes.split('-').map(Number) as [number, number]
      const ini = [primerDiaMes(a, m), contrato.fechaIngreso].sort().at(-1)!
      const fin = [ultimoDiaMes(a, m), retiro].sort()[0]!
      pesoMesContrato.set(mes, fechasEntre(ini, fin).reduce((s, f) => s + pesoDia(f, f === ini), 0))
    }
    return pesoMesContrato.get(mes)!
  }

  /** Recorre un tramo: días que cuentan (sin licencia no remunerada) y salario devengado. */
  function analizar(t: { desde: string; hasta: string }) {
    let dias = 0
    let diasLnr = 0
    let salario = 0
    let diasLaborados = 0
    const porMes = new Map<string, { trabajables: number; conNovedad: number; valor: number }>()
    for (const fecha of fechasEntre(t.desde, t.hasta)) {
      const peso = pesoDia(fecha, fecha === t.desde)
      if (!peso) continue
      const n = novedadEn(fecha)
      if (n?.tipo === 'licencia_no_remunerada') {
        diasLnr += peso
        continue
      }
      dias += peso
      const s = salarioEnFecha(contrato.salarios, fecha)
      if (!s) throw new ErrorNomina(`No hay salario vigente el ${fecha}.`)
      if (!porDias) {
        salario += valorDia(s) * peso
        continue
      }
      const m = porMes.get(claveMes(fecha)) ?? { trabajables: 0, conNovedad: 0, valor: 0 }
      if (n) m.conNovedad += peso
      else m.trabajables += peso
      porMes.set(claveMes(fecha), m)
    }
    if (porDias) {
      for (const [mes, m] of porMes) {
        const [a, mm] = mes.split('-').map(Number) as [number, number]
        const informados = entrada.diasLaboradosPorMes?.[mes]
        if (informados === undefined) throw new ErrorNomina(`Faltan los días trabajados de ${NOMBRE_MES[mm - 1]} ${a}.`)
        // Como en la nómina: los días se pagan con el valor vigente al final del mes.
        const vd = valorDia(salarioEnFecha(contrato.salarios, [ultimoDiaMes(a, mm), retiro].sort()[0]!)!)
        // Si el tramo toma solo parte del mes, se prorratean los días informados.
        const proporcion = m.trabajables + m.conNovedad >= pesoMes(mes) ? 1 : (m.trabajables + m.conNovedad) / pesoMes(mes)
        const laborados = informados * proporcion
        diasLaborados += laborados
        salario += vd * (laborados + m.conNovedad)
      }
    }
    return { dias, diasLnr, salario, diasLaborados }
  }

  /** Base mensual de cesantías y prima: salario (vigente o promedio) más auxilio. */
  function baseMensual(t: { desde: string; hasta: string }, a: ReturnType<typeof analizar>) {
    const p = parametros(partesFecha(t.hasta).anio)
    const final = salarioEnFecha(contrato.salarios, t.hasta)!
    let salario: number
    let nota: string
    if (porDias) {
      salario = (a.salario * 30) / a.dias
      nota = `promedio de lo devengado (${pesos(a.salario)} en ${fmtDias(a.dias)})`
    } else {
      const limite = restarMeses(t.hasta, reglas.mesesCambioSalarioPromedio)
      const cambio = contrato.salarios.some((s) => s.vigenteDesde > t.desde && s.vigenteDesde > limite && s.vigenteDesde <= t.hasta)
      if (cambio) {
        salario = (a.salario * 30) / a.dias
        nota = `promedio, porque el salario cambió en los últimos ${reglas.mesesCambioSalarioPromedio} meses`
      } else {
        salario = mensual(final)
        nota = 'salario vigente'
      }
    }
    let auxilio = 0
    if (mensual(final) <= p.topeAuxilioSmmlv * p.smmlv) auxilio = porDias ? (p.auxilioTransporte * a.diasLaborados) / a.dias : p.auxilioTransporte
    return { salario, auxilio, nota }
  }

  const lineas: LineaLiquidacion[] = []
  const pagosNuevos: PagoPrestacion[] = []
  const yaPagado = (concepto: ConceptoPago, t: { desde: string; hasta: string }) =>
    pagos.filter((x) => x.concepto === concepto && x.desde <= t.hasta && x.hasta >= t.desde).reduce((s, x) => s + x.valor, 0)

  function prestacion(concepto: 'cesantias' | 'intereses_cesantias' | 'prima', t: Tramo, bruto: number, dias: number, base: number, explicacion: string) {
    const pagado = yaPagado(concepto, t)
    const valor = Math.max(0, bruto - pagado)
    if (pagado > bruto) avisos.push(`Lo ya pagado de ${concepto === 'prima' ? 'prima' : concepto === 'cesantias' ? 'cesantías' : 'intereses'} del ${t.periodo} (${pesos(pagado)}) supera lo causado (${pesos(bruto)}).`)
    lineas.push({
      concepto,
      tipo: 'devengo',
      valor,
      dias,
      base: alPeso(base),
      periodo: t.periodo,
      desde: t.desde,
      hasta: t.hasta,
      descontado: pagado || undefined,
      explicacion: pagado ? `${explicacion} = ${pesos(bruto)}, menos ${pesos(pagado)} ya pagado` : explicacion,
    })
    if (valor) pagosNuevos.push({ concepto, desde: t.desde, hasta: t.hasta, valor })
  }

  // --- Cesantías e intereses, por año
  let diasTotales = 0
  for (const t of partir(desde, hasta, false)) {
    const a = analizar(t)
    diasTotales += a.dias
    if (!a.dias || (!incluye('cesantias') && !incluye('intereses_cesantias'))) continue
    const b = baseMensual(t, a)
    const base = b.salario + b.auxilio
    const cesantias = alPeso((base * a.dias) / 360)
    const lnr = a.diasLnr ? `, sin ${fmtDias(a.diasLnr)} de licencia no remunerada` : ''
    const textoBase = `(${pesos(b.salario)} ${b.nota}${b.auxilio ? ` + auxilio ${pesos(b.auxilio)}` : ''})`
    if (incluye('cesantias')) prestacion('cesantias', t, cesantias, a.dias, base, `${textoBase} × ${fmtDias(a.dias)}${lnr} / 360`)
    if (incluye('intereses_cesantias')) {
      // Los intereses se calculan sobre las cesantías del año, aunque ya se hayan consignado.
      const intereses = alPeso((cesantias * a.dias * LIMITES.interesesCesantias) / 100 / 360)
      prestacion('intereses_cesantias', t, intereses, a.dias, cesantias, `${pesos(cesantias)} de cesantías × ${fmtDias(a.dias)} × ${LIMITES.interesesCesantias} % / 360`)
    }
  }

  // --- Prima, por semestre
  if (incluye('prima')) {
    for (const t of partir(desde, hasta, true)) {
      const a = analizar(t)
      if (!a.dias) continue
      const b = baseMensual(t, a)
      const base = b.salario + b.auxilio
      const lnr = a.diasLnr ? `, sin ${fmtDias(a.diasLnr)} de licencia no remunerada` : ''
      prestacion('prima', t, alPeso((base * a.dias) / 360), a.dias, base, `(${pesos(b.salario)} ${b.nota}${b.auxilio ? ` + auxilio ${pesos(b.auxilio)}` : ''}) × ${fmtDias(a.dias)}${lnr} / 360`)
    }
  }

  // --- Vacaciones: 15 días hábiles por año, menos lo disfrutado y lo ya pagado
  const total = analizar({ desde, hasta })
  const causados = (total.dias * LIMITES.diasVacacionesPorAnio) / 360
  let disfrutados = 0
  for (const fecha of fechasEntre(desde, hasta)) {
    const n = novedadEn(fecha)
    if (n?.tipo !== 'vacaciones_disfrutadas') continue
    const diaSemana = new Date(`${fecha}T00:00:00Z`).getUTCDay()
    if (diaSemana !== 0 && (reglas.sabadoHabil || diaSemana !== 6)) disfrutados++
  }
  const pagosVacaciones = pagos.filter((x) => x.concepto === 'vacaciones' && x.desde <= hasta && x.hasta >= desde)
  const diasPagados = pagosVacaciones.reduce((s, x) => s + (x.dias ?? 0), 0)
  const pendientesExactos = causados - disfrutados - diasPagados
  const pendientes = redondear2(pendientesExactos)
  if (pendientes < 0) avisos.push(`Se han tomado o pagado ${fmtDias(-pendientes)} de vacaciones más de las causadas en el período (vacaciones anticipadas).`)
  if (incluye('vacaciones') && total.dias) {
    const final = salarioEnFecha(contrato.salarios, hasta)!
    const salarioBase = porDias ? (total.salario * 30) / total.dias : mensual(final)
    const diasPagar = Math.max(0, pendientes)
    const valor = alPeso((salarioBase / 30) * Math.max(0, pendientesExactos))
    const descuentos = [disfrutados ? `${fmtDias(disfrutados)} disfrutados` : '', diasPagados ? `${fmtDias(diasPagados)} ya pagados` : ''].filter(Boolean).join(' y ')
    lineas.push({
      concepto: 'vacaciones_compensadas',
      tipo: 'devengo',
      valor,
      dias: diasPagar,
      base: alPeso(salarioBase),
      desde,
      hasta,
      explicacion:
        `${fmtDias(redondear2(causados))} causados (${fmtDias(total.dias)} × 15 / 360)` +
        (descuentos ? `, menos ${descuentos}` : '') +
        ` = ${fmtDias(diasPagar)} × ${pesos(salarioBase)} / 30 (${porDias ? 'salario promedio' : 'salario vigente'}, sin auxilio)`,
    })
    if (valor) pagosNuevos.push({ concepto: 'vacaciones', desde, hasta, valor, dias: diasPagar })
  }

  // --- Salario pendiente, con la nómina del mes recortada a los días por pagar
  if (incluye('salario') || incluye('auxilio_transporte') || incluye('seguridad_social')) {
    const inicioSalario = entrada.salarioDesde && entrada.salarioDesde > desde ? entrada.salarioDesde : desde
    if (inicioSalario <= hasta) {
      const recortado: ContratoNomina = { ...contrato, fechaIngreso: inicioSalario > contrato.fechaIngreso ? inicioSalario : contrato.fechaIngreso, fechaRetiro: hasta }
      let { anio, mes } = partesFecha(inicioSalario)
      const fin = partesFecha(hasta)
      while (anio < fin.anio || (anio === fin.anio && mes <= fin.mes)) {
        const clave = `${anio}-${String(mes).padStart(2, '0')}`
        let diasLaborados: number | undefined
        if (porDias) {
          const informados = entrada.diasLaboradosPorMes?.[clave]
          if (informados === undefined) throw new ErrorNomina(`Faltan los días trabajados de ${NOMBRE_MES[mes - 1]} ${anio}.`)
          diasLaborados = informados
        }
        const r = calcularNominaMes({ anio, mes, contrato: recortado, parametros: parametros(anio), novedades, diasLaborados }, reglas)
        if (r) {
          const periodo = `${NOMBRE_MES[mes - 1]} ${anio}`
          for (const l of r.lineas) {
            const grupo: GrupoLiquidacion | null =
              l.tipo === 'devengo' ? (l.concepto === 'auxilio_transporte' ? 'auxilio_transporte' : 'salario') : l.tipo === 'provision' ? null : 'seguridad_social'
            if (!grupo || !incluye(grupo)) continue
            lineas.push({
              concepto: l.concepto,
              tipo: l.tipo as LineaLiquidacion['tipo'],
              valor: l.valor,
              dias: l.dias,
              base: l.base,
              periodo,
              desde: r.desde,
              hasta: r.hasta,
              explicacion: l.explicacion,
            })
          }
          avisos.push(...r.avisos.map((x) => `${periodo}: ${x}`))
        }
        mes++
        if (mes > 12) {
          mes = 1
          anio++
        }
      }
    }
  }

  // Orden: salario pendiente, prestaciones, deducciones, aportes.
  const orden = (l: LineaLiquidacion) =>
    l.tipo === 'aporte_empleador' ? 4 : l.tipo === 'deduccion' ? 3 : ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones_compensadas'].includes(l.concepto) ? 2 : 1
  lineas.sort((a, b) => orden(a) - orden(b))

  const suma = (tipo: LineaLiquidacion['tipo']) => lineas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0)
  const devengado = suma('devengo')
  const deducciones = suma('deduccion')
  return {
    desde,
    hasta,
    dias: diasTotales,
    diasVacacionesPendientes: pendientes,
    lineas,
    totales: { devengado, deducciones, neto: devengado - deducciones, aportesEmpleador: suma('aporte_empleador') },
    pagos: pagosNuevos,
    avisos,
  }
}
