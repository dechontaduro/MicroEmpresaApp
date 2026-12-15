/**
 * Nómina de un contrato en un mes. Recorre el mes día por día (mes comercial
 * de 30 días), clasifica cada día (trabajado o con novedad) con el salario
 * vigente ese día, y a partir de ahí calcula devengos, IBC, aportes y
 * provisiones. Cada línea explica su cálculo.
 */
import { formatearPesos } from '@/core/utils/dinero'
import { diasCalendario, fechasEntre, pesoDia, primerDiaMes, semanasCotizacion, ultimoDiaMes } from './dias'
import { LIMITES, REGLAS_POR_DEFECTO, type ReglasCalculo } from './reglas'
import type {
  ContratoNomina,
  DiasNomina,
  EntradaNomina,
  LineaNomina,
  NovedadNomina,
  ResultadoNomina,
  SalarioNomina,
  TipoNovedad,
} from './tipos'

/** Error en los datos de entrada: el cálculo no se puede hacer. */
export class ErrorNomina extends Error {}

// ---------------------------------------------------------------------------
// Redondeos

/** Quita el ruido de punto flotante (p. ej. 56940.00000001). */
function limpiar(x: number): number {
  return Math.round(x * 1e6) / 1e6
}

/** Valores devengados y deducciones del empleado: al peso más cercano. */
export function alPeso(x: number): number {
  return Math.round(limpiar(x))
}

/** IBC: al peso superior. */
export function alPesoSuperior(x: number): number {
  return Math.ceil(limpiar(x))
}

/** Aportes de la planilla PILA: al múltiplo de 100 superior. */
export function alCienSuperior(x: number): number {
  return Math.ceil(limpiar(x) / 100) * 100
}

const pct = (base: number, porcentaje: number) => (base * porcentaje) / 100
const pesos = (v: number) => formatearPesos(Math.round(v))
const fmtPct = (p: number) => `${p.toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`
const fmtDias = (d: number) => `${d} ${d === 1 ? 'día' : 'días'}`

// ---------------------------------------------------------------------------
// Clasificación de los días del mes

type Categoria = 'trabajado' | TipoNovedad
type Banda = 'empleador' | 'eps' | 'eps_50' | null

interface Tramo {
  categoria: Categoria
  salario: SalarioNomina
  banda: Banda
  dias: number
}

function salarioEnFecha(salarios: SalarioNomina[], fecha: string): SalarioNomina | null {
  let elegido: SalarioNomina | null = null
  for (const s of salarios) if (s.vigenteDesde <= fecha && (!elegido || s.vigenteDesde > elegido.vigenteDesde)) elegido = s
  return elegido
}

/** Valor de un día de salario: mensual / 30, o el valor diario pactado. */
function valorDia(s: SalarioNomina): number {
  return s.tipoSalario === 'diario' ? s.valor : s.valor / 30
}

/** Salario mensual equivalente, para topes (auxilio, exoneración). */
function mensualEquivalente(s: SalarioNomina): number {
  return s.tipoSalario === 'diario' ? s.valor * 30 : s.valor
}

function validarNovedades(novedades: NovedadNomina[]) {
  for (const n of novedades) {
    if (n.fechaFin < n.fechaInicio) throw new ErrorNomina(`La novedad ${n.tipo} termina antes de empezar (${n.fechaInicio} a ${n.fechaFin}).`)
  }
  const ordenadas = [...novedades].sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio))
  for (let i = 1; i < ordenadas.length; i++) {
    const a = ordenadas[i - 1]!
    const b = ordenadas[i]!
    if (b.fechaInicio <= a.fechaFin)
      throw new ErrorNomina(`Hay novedades que se cruzan: ${a.tipo} (${a.fechaInicio} a ${a.fechaFin}) y ${b.tipo} (${b.fechaInicio} a ${b.fechaFin}).`)
  }
}

function bandaIncapacidad(n: NovedadNomina, fecha: string): { banda: Banda; dia: number } {
  const dia = (n.diasPrevios ?? 0) + diasCalendario(n.fechaInicio, fecha)
  if (dia <= LIMITES.diasIncapacidadEmpleador) return { banda: 'empleador', dia }
  if (dia <= LIMITES.diasIncapacidadPorcentajePleno) return { banda: 'eps', dia }
  return { banda: 'eps_50', dia }
}

function clasificarDias(contrato: ContratoNomina, desde: string, hasta: string, novedades: NovedadNomina[], avisos: string[]) {
  const tramos = new Map<string, Tramo>()
  let periodo = 0
  let incapacidadMayor180 = false

  for (const fecha of fechasEntre(desde, hasta)) {
    const peso = pesoDia(fecha, fecha === desde)
    periodo += peso
    if (!peso) continue
    const salario = salarioEnFecha(contrato.salarios, fecha)
    if (!salario) throw new ErrorNomina(`No hay salario vigente el ${fecha}.`)
    const novedad = novedades.find((n) => n.fechaInicio <= fecha && fecha <= n.fechaFin)
    const categoria: Categoria = novedad?.tipo ?? 'trabajado'
    let banda: Banda = null
    if (novedad?.tipo === 'incapacidad_general') {
      const r = bandaIncapacidad(novedad, fecha)
      banda = r.banda
      if (r.dia > LIMITES.diasIncapacidadMaxEps) incapacidadMayor180 = true
    }
    const clave = `${categoria}|${salario.vigenteDesde}|${banda}`
    const tramo = tramos.get(clave) ?? { categoria, salario, banda, dias: 0 }
    tramo.dias += peso
    tramos.set(clave, tramo)
  }

  if (incapacidadMayor180)
    avisos.push('La incapacidad supera 180 días: desde el día 181 la debe pagar el fondo de pensiones. Revisa el cálculo.')
  return { tramos: [...tramos.values()], periodo }
}

const sumarDiasDe = (tramos: Tramo[], ...categorias: Categoria[]) =>
  tramos.filter((t) => categorias.includes(t.categoria)).reduce((s, t) => s + t.dias, 0)

// ---------------------------------------------------------------------------
// Cálculo principal

/**
 * Calcula la nómina del mes. Devuelve null si el contrato no estuvo vigente
 * ningún día del mes. Lanza ErrorNomina si faltan datos.
 */
export function calcularNominaMes(entrada: EntradaNomina, reglas: ReglasCalculo = REGLAS_POR_DEFECTO): ResultadoNomina | null {
  const { anio, mes, contrato, parametros: p } = entrada
  const novedades = entrada.novedades ?? []
  const avisos: string[] = []

  const desde = [primerDiaMes(anio, mes), contrato.fechaIngreso].sort().at(-1)!
  const hasta = [ultimoDiaMes(anio, mes), contrato.fechaRetiro ?? '9999-12-31'].sort()[0]!
  if (desde > hasta) return null
  if (p.anio !== anio) avisos.push(`Se usaron los parámetros de ${p.anio} para una nómina de ${anio}.`)
  if (p.smmlv <= 0) throw new ErrorNomina(`Los parámetros de ${p.anio} no tienen salario mínimo.`)
  validarNovedades(novedades)

  const { tramos, periodo } = clasificarDias(contrato, desde, hasta, novedades, avisos)
  const porDias = contrato.jornada === 'por_dias'
  const smmlvDia = p.smmlv / 30
  const salarioFinal = salarioEnFecha(contrato.salarios, hasta)!

  const diasNovedad = (t: TipoNovedad) => sumarDiasDe(tramos, t)
  const diasTrabajables = sumarDiasDe(tramos, 'trabajado')
  let laborados = diasTrabajables
  if (porDias) {
    if (entrada.diasLaborados === undefined) throw new ErrorNomina('La jornada por días necesita los días trabajados en el mes.')
    if (!Number.isInteger(entrada.diasLaborados) || entrada.diasLaborados < 0) throw new ErrorNomina('Los días trabajados deben ser un número entero.')
    if (entrada.diasLaborados > diasTrabajables)
      throw new ErrorNomina(`Los días trabajados (${entrada.diasLaborados}) superan los días disponibles del período (${diasTrabajables}).`)
    laborados = entrada.diasLaborados
    if (contrato.salarios.some((s) => s.vigenteDesde > desde && s.vigenteDesde <= hasta))
      avisos.push('El salario por día cambió dentro del mes: los días trabajados se pagan con el valor vigente al final del período.')
  }

  const dias: DiasNomina = {
    periodo,
    laborados,
    vacaciones: diasNovedad('vacaciones_disfrutadas'),
    licenciaRemunerada: diasNovedad('licencia_remunerada'),
    incapacidad: diasNovedad('incapacidad_general') + diasNovedad('incapacidad_laboral'),
    licenciaMaternidadPaternidad: diasNovedad('licencia_maternidad') + diasNovedad('licencia_paternidad'),
    licenciaNoRemunerada: diasNovedad('licencia_no_remunerada'),
  }

  const lineas: LineaNomina[] = []
  const devengo = (l: Omit<LineaNomina, 'tipo'>) => {
    if (l.valor) lineas.push({ ...l, tipo: 'devengo' })
    return l.valor
  }

  // --- Salario
  let salario = 0
  if (porDias) {
    const vd = valorDia(salarioFinal)
    salario = devengo({
      concepto: 'salario',
      dias: laborados,
      base: vd,
      valor: alPeso(vd * laborados),
      pagador: 'empleador',
      explicacion: `${fmtDias(laborados)} trabajados × ${pesos(vd)} por día`,
    })
  } else {
    for (const t of tramos.filter((x) => x.categoria === 'trabajado')) {
      const vd = valorDia(t.salario)
      salario += devengo({
        concepto: 'salario',
        dias: t.dias,
        base: t.salario.valor,
        valor: alPeso(vd * t.dias),
        pagador: 'empleador',
        explicacion: `${pesos(t.salario.valor)} / 30 × ${fmtDias(t.dias)}`,
      })
    }
  }

  // --- Novedades pagadas
  let vacaciones = 0
  let licenciaRemunerada = 0
  let incapacidades = 0
  let licenciasEps = 0
  const pisoIncapacidad = !reglas.pisoIncapacidadSoloJornadaCompleta || contrato.jornada === 'completa'

  for (const t of tramos) {
    const vd = valorDia(t.salario)
    const base = `${pesos(vd)} por día × ${fmtDias(t.dias)}`
    switch (t.categoria) {
      case 'vacaciones_disfrutadas':
        vacaciones += devengo({ concepto: 'vacaciones', dias: t.dias, base: vd, valor: alPeso(vd * t.dias), pagador: 'empleador', explicacion: `Salario básico: ${base}` })
        break
      case 'licencia_remunerada':
        licenciaRemunerada += devengo({ concepto: 'licencia_remunerada', dias: t.dias, base: vd, valor: alPeso(vd * t.dias), pagador: 'empleador', explicacion: base })
        break
      case 'incapacidad_laboral':
        incapacidades += devengo({ concepto: 'incapacidad_laboral', dias: t.dias, base: vd, porcentaje: 100, valor: alPeso(vd * t.dias), pagador: 'arl', explicacion: `100 % a cargo de la ARL: ${base}` })
        break
      case 'licencia_maternidad':
      case 'licencia_paternidad':
        licenciasEps += devengo({ concepto: t.categoria, dias: t.dias, base: vd, porcentaje: 100, valor: alPeso(vd * t.dias), pagador: 'eps', explicacion: `100 % a cargo de la EPS: ${base}` })
        break
      case 'incapacidad_general': {
        const porcentaje = t.banda === 'eps_50' ? LIMITES.porcentajeIncapacidadDesde91 : p.incapacidadGeneral
        let diario = pct(vd, porcentaje)
        let nota = `${fmtPct(porcentaje)} de ${pesos(vd)}`
        if (pisoIncapacidad && diario < smmlvDia) {
          diario = Math.min(smmlvDia, vd)
          nota += ` (sube al mínimo diario ${pesos(diario)})`
        }
        const empleador = t.banda === 'empleador'
        incapacidades += devengo({
          concepto: empleador ? 'incapacidad_general_empleador' : 'incapacidad_general_eps',
          dias: t.dias,
          base: vd,
          porcentaje,
          valor: alPeso(diario * t.dias),
          pagador: empleador ? 'empleador' : 'eps',
          explicacion: `${empleador ? 'Días 1 y 2, a cargo del empleador' : 'Desde el día 3, a cargo de la EPS'}: ${nota} × ${fmtDias(t.dias)}`,
        })
        break
      }
    }
  }

  // --- Auxilio de transporte: días realmente trabajados con salario hasta el tope
  const tope = p.topeAuxilioSmmlv * p.smmlv
  const auxDia = p.auxilioTransporte / 30
  let diasAuxilio = 0
  if (porDias) {
    if (mensualEquivalente(salarioFinal) <= tope) diasAuxilio = laborados
  } else {
    diasAuxilio = tramos.filter((t) => t.categoria === 'trabajado' && mensualEquivalente(t.salario) <= tope).reduce((s, t) => s + t.dias, 0)
  }
  const auxilio = devengo({
    concepto: 'auxilio_transporte',
    dias: diasAuxilio,
    base: p.auxilioTransporte,
    valor: alPeso(auxDia * diasAuxilio),
    pagador: 'empleador',
    explicacion: `${pesos(p.auxilioTransporte)} / 30 × ${fmtDias(diasAuxilio)} trabajados (salario hasta ${p.topeAuxilioSmmlv} mínimos)`,
  })

  // --- IBC
  const topeIbc = LIMITES.topeIbcSmmlv * p.smmlv
  const baseSaludPension = salario + vacaciones + licenciaRemunerada + incapacidades + licenciasEps
  const diasCotizables = periodo - dias.licenciaNoRemunerada
  let minimoSaludPension = (p.smmlv * diasCotizables) / 30
  let minimoArl = (p.smmlv * diasTrabajables) / 30
  let notaMinimo = `mínimo ${fmtDias(diasCotizables)} de salario mínimo`

  if (contrato.modalidadCotizacion === 'por_semanas') {
    const semanas = semanasCotizacion(laborados)
    const devengadoMes = porDias ? salario : mensualEquivalente(salarioFinal)
    if (devengadoMes >= p.smmlv) {
      avisos.push('Cotiza por semanas pero devenga un salario mínimo o más: se cotiza por el mes (Decreto 2616 de 2013).')
    } else {
      minimoSaludPension = (p.smmlv / 4) * semanas
      if (reglas.arlPorSemanas) minimoArl = minimoSaludPension
      notaMinimo = `cotización por ${semanas} ${semanas === 1 ? 'semana' : 'semanas'} (${fmtDias(laborados)} trabajados)`
    }
  }

  const ibcSaludPension = diasCotizables > 0 ? alPesoSuperior(Math.min(Math.max(baseSaludPension, minimoSaludPension), topeIbc)) : 0

  // Pensión durante la licencia no remunerada: sobre el salario de esos días.
  let ibcLnr = 0
  if (dias.licenciaNoRemunerada && reglas.pensionEnLicenciaNoRemunerada !== 'ninguna') {
    const valorLnr = tramos.filter((t) => t.categoria === 'licencia_no_remunerada').reduce((s, t) => s + valorDia(t.salario) * t.dias, 0)
    const minimoLnr = (p.smmlv * dias.licenciaNoRemunerada) / 30
    ibcLnr = alPesoSuperior(Math.min(Math.max(valorLnr, minimoLnr), topeIbc - ibcSaludPension))
  }

  const salarioTrabajado = salario
  const ibcArl = diasTrabajables > 0 || laborados > 0 ? alPesoSuperior(Math.min(Math.max(salarioTrabajado, minimoArl), topeIbc)) : 0
  const baseParafiscales = alPesoSuperior(salario + vacaciones + licenciaRemunerada)

  // --- Exoneración 114-1 (salud empleador, ICBF y SENA)
  const devengoReferencia = porDias ? salario : mensualEquivalente(salarioFinal)
  const exonerado = p.aplicaExoneracion114 && devengoReferencia < LIMITES.topeExoneracionSmmlv * p.smmlv

  // --- Aportes
  const deduccion = (l: Omit<LineaNomina, 'tipo'>) => l.valor && lineas.push({ ...l, tipo: 'deduccion' })
  const aporte = (l: Omit<LineaNomina, 'tipo'>) => l.valor && lineas.push({ ...l, tipo: 'aporte_empleador' })
  const ibcTexto = `IBC ${pesos(ibcSaludPension)} (${baseSaludPension >= minimoSaludPension ? 'lo devengado' : notaMinimo})`

  if (contrato.aportaSalud && ibcSaludPension) {
    const empleado = alPeso(pct(ibcSaludPension, p.saludEmpleado))
    const porcentajeTotal = p.saludEmpleado + (exonerado ? 0 : p.saludEmpleador)
    const total = alCienSuperior(pct(ibcSaludPension, porcentajeTotal))
    deduccion({ concepto: 'salud_empleado', base: ibcSaludPension, porcentaje: p.saludEmpleado, valor: empleado, explicacion: `${fmtPct(p.saludEmpleado)} del ${ibcTexto}` })
    aporte({
      concepto: 'salud_empleador',
      base: ibcSaludPension,
      porcentaje: exonerado ? 0 : p.saludEmpleador,
      valor: total - empleado,
      explicacion: exonerado
        ? 'Exonerado (art. 114-1 E.T.): solo el ajuste al múltiplo de 100 de la planilla'
        : `${fmtPct(p.saludEmpleador)} del IBC ${pesos(ibcSaludPension)}, con el total de salud ajustado al múltiplo de 100`,
    })
  }

  if (ibcSaludPension || ibcLnr) {
    const empleadoAsumeLnr = reglas.pensionEnLicenciaNoRemunerada === 'total'
    const empleado = alPeso(pct(ibcSaludPension, p.pensionEmpleado) + (empleadoAsumeLnr ? pct(ibcLnr, p.pensionEmpleado) : 0))
    const porcentajeLnr = p.pensionEmpleador + (empleadoAsumeLnr ? p.pensionEmpleado : 0)
    const total = alCienSuperior(pct(ibcSaludPension, p.pensionEmpleado + p.pensionEmpleador) + pct(ibcLnr, porcentajeLnr))
    const notaLnr = ibcLnr ? ` + licencia no remunerada sobre ${pesos(ibcLnr)}` : ''
    deduccion({ concepto: 'pension_empleado', base: ibcSaludPension, porcentaje: p.pensionEmpleado, valor: empleado, explicacion: `${fmtPct(p.pensionEmpleado)} del ${ibcTexto}${empleadoAsumeLnr ? notaLnr : ''}` })
    aporte({
      concepto: 'pension_empleador',
      base: ibcSaludPension + ibcLnr,
      porcentaje: p.pensionEmpleador,
      valor: total - empleado,
      explicacion: `${fmtPct(p.pensionEmpleador)} del IBC ${pesos(ibcSaludPension)}${notaLnr}, con el total de pensión ajustado al múltiplo de 100`,
    })

    const enMinimos = ibcSaludPension / p.smmlv
    const tramo = p.fondoSolidaridad.find((f) => enMinimos >= f.desdeSmmlv && (f.hastaSmmlv === null || enMinimos < f.hastaSmmlv))
    if (tramo)
      deduccion({
        concepto: 'fondo_solidaridad',
        base: ibcSaludPension,
        porcentaje: tramo.porcentaje,
        valor: alCienSuperior(pct(ibcSaludPension, tramo.porcentaje)),
        explicacion: `${fmtPct(tramo.porcentaje)} del IBC (${enMinimos.toLocaleString('es-CO', { maximumFractionDigits: 2 })} salarios mínimos)`,
      })
  }

  const tarifaArl = p.tarifasArl[contrato.claseRiesgoArl]
  if (ibcArl)
    aporte({
      concepto: 'arl',
      base: ibcArl,
      porcentaje: tarifaArl,
      valor: alCienSuperior(pct(ibcArl, tarifaArl)),
      explicacion: `Riesgo ${contrato.claseRiesgoArl}: ${fmtPct(tarifaArl)} de ${pesos(ibcArl)} (${salarioTrabajado >= minimoArl ? 'días trabajados' : 'mínimo de cotización'})`,
    })

  if (baseParafiscales) {
    aporte({ concepto: 'caja', base: baseParafiscales, porcentaje: p.caja, valor: alCienSuperior(pct(baseParafiscales, p.caja)), explicacion: `${fmtPct(p.caja)} de ${pesos(baseParafiscales)} (salario, vacaciones y licencias pagadas)` })
    if (!exonerado) {
      aporte({ concepto: 'icbf', base: baseParafiscales, porcentaje: p.icbf, valor: alCienSuperior(pct(baseParafiscales, p.icbf)), explicacion: `${fmtPct(p.icbf)} de ${pesos(baseParafiscales)}` })
      aporte({ concepto: 'sena', base: baseParafiscales, porcentaje: p.sena, valor: alCienSuperior(pct(baseParafiscales, p.sena)), explicacion: `${fmtPct(p.sena)} de ${pesos(baseParafiscales)}` })
    }
  }

  // --- Provisiones (informativas): sobre el salario de los días pagados, sin licencias no remuneradas
  const diasConSalario = porDias
    ? laborados + periodo - diasTrabajables - dias.licenciaNoRemunerada
    : periodo - dias.licenciaNoRemunerada
  const baseSalarioPrestaciones = porDias
    ? valorDia(salarioFinal) * diasConSalario
    : tramos.filter((t) => t.categoria !== 'licencia_no_remunerada').reduce((s, t) => s + valorDia(t.salario) * t.dias, 0)
  const basePrestaciones = baseSalarioPrestaciones + auxilio
  const provision = (l: Omit<LineaNomina, 'tipo'>) => l.valor && lineas.push({ ...l, tipo: 'provision' })
  const cesantias = alPeso(basePrestaciones / 12)
  provision({ concepto: 'cesantias', base: alPeso(basePrestaciones), dias: diasConSalario, valor: cesantias, explicacion: `(salario ${pesos(baseSalarioPrestaciones)} + auxilio ${pesos(auxilio)}) × 30 / 360` })
  provision({ concepto: 'intereses_cesantias', base: cesantias, porcentaje: LIMITES.interesesCesantias, valor: alPeso(pct(cesantias, LIMITES.interesesCesantias)), explicacion: `${LIMITES.interesesCesantias} % de las cesantías del mes` })
  provision({ concepto: 'prima', base: alPeso(basePrestaciones), dias: diasConSalario, valor: alPeso(basePrestaciones / 12), explicacion: `(salario ${pesos(baseSalarioPrestaciones)} + auxilio ${pesos(auxilio)}) × 30 / 360` })
  provision({ concepto: 'vacaciones_provision', base: alPeso(baseSalarioPrestaciones), dias: diasConSalario, valor: alPeso(baseSalarioPrestaciones / 24), explicacion: `Salario ${pesos(baseSalarioPrestaciones)} × 15 / 360 (sin auxilio)` })

  // --- Totales
  const suma = (tipo: LineaNomina['tipo']) => lineas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0)
  const devengado = suma('devengo')
  const deducciones = suma('deduccion')
  const aportesEmpleador = suma('aporte_empleador')
  const provisiones = suma('provision')

  return {
    contratoId: contrato.id,
    anio,
    mes,
    desde,
    hasta,
    dias,
    ibc: { saludPension: ibcSaludPension, pensionLicenciaNoRemunerada: ibcLnr, arl: ibcArl, parafiscales: baseParafiscales },
    exonerado,
    lineas,
    totales: {
      devengado,
      deducciones,
      neto: devengado - deducciones,
      aportesEmpleador,
      provisiones,
      costoTotal: devengado + aportesEmpleador + provisiones,
    },
    avisos,
  }
}
