/**
 * Reglas de contratación sin acceso a la base: validaciones, salario vigente
 * en una fecha e historial. Se prueban con Vitest.
 */
import { formatearPesos } from '@/core/utils/dinero'
import { hoyIso, partesFecha } from '@/core/utils/fechas'
import type {
  CondicionesContrato,
  Contrato,
  DatosSalario,
  Jornada,
  MotivoRetiro,
  MotivoSalario,
  SalarioContrato,
  TipoContrato,
  TipoSalario,
} from './schema'

export const NOMBRES_TIPO_CONTRATO: Record<TipoContrato, string> = {
  indefinido: 'Término indefinido',
  fijo: 'Término fijo',
  obra_labor: 'Obra o labor',
}

export const NOMBRES_JORNADA: Record<Jornada, string> = {
  completa: 'Tiempo completo',
  medio_tiempo: 'Medio tiempo',
  por_dias: 'Por días',
}

export const NOMBRES_MOTIVO_RETIRO: Record<MotivoRetiro, string> = {
  renuncia: 'Renuncia voluntaria',
  terminacion_contrato: 'Terminación del contrato',
  despido_justa_causa: 'Despido con justa causa',
  despido_sin_justa_causa: 'Despido sin justa causa',
  mutuo_acuerdo: 'Mutuo acuerdo',
  otro: 'Otro',
}

export const NOMBRES_MOTIVO_SALARIO: Record<MotivoSalario, string> = {
  inicial: 'Salario inicial',
  ajuste_anual: 'Ajuste anual',
  ascenso: 'Ascenso o cambio de cargo',
  otro: 'Otro',
}

/** Fecha que representa "sin fecha de retiro" al comparar períodos. */
const SIN_FIN = '9999-12-31'

type Periodo = Pick<Contrato, 'id' | 'fechaIngreso' | 'fechaRetiro'>

/** Las jornadas por días se pactan con valor diario; las demás con valor mensual. */
export function tipoSalarioDeJornada(jornada: Jornada): TipoSalario {
  return jornada === 'por_dias' ? 'diario' : 'mensual'
}

export type EstadoContrato = 'vigente' | 'retirado' | 'futuro'

export function estadoContrato(c: Pick<Contrato, 'fechaIngreso' | 'fechaRetiro'>, hoy = hoyIso()): EstadoContrato {
  if (c.fechaIngreso > hoy) return 'futuro'
  if (c.fechaRetiro && c.fechaRetiro < hoy) return 'retirado'
  return 'vigente'
}

/** Salario vigente en una fecha: el registro más reciente con `vigenteDesde <= fecha`. */
export function salarioEnFecha<T extends Pick<SalarioContrato, 'vigenteDesde'>>(salarios: T[], fecha: string): T | null {
  let elegido: T | null = null
  for (const s of salarios) {
    if (s.vigenteDesde <= fecha && (!elegido || s.vigenteDesde > elegido.vigenteDesde)) elegido = s
  }
  return elegido
}

/** Primer contrato que se cruza con el período dado (sin contar `excluirId`). */
export function contratoQueSeCruza(
  periodo: { fechaIngreso: string; fechaRetiro: string | null },
  otros: Periodo[],
  excluirId?: number,
): Periodo | null {
  const ini = periodo.fechaIngreso
  const fin = periodo.fechaRetiro ?? SIN_FIN
  return otros.find((o) => o.id !== excluirId && o.fechaIngreso <= fin && ini <= (o.fechaRetiro ?? SIN_FIN)) ?? null
}

function fechaValida(f: string | null | undefined): boolean {
  if (!f) return false
  try {
    partesFecha(f)
    return true
  } catch {
    return false
  }
}

export function validarCondiciones(c: CondicionesContrato): string[] {
  const errores: string[] = []
  if (!fechaValida(c.fechaIngreso)) errores.push('Indica la fecha de ingreso.')
  if (!c.cargo.trim()) errores.push('Escribe el cargo.')
  if (c.tipoContrato === 'fijo') {
    if (!fechaValida(c.fechaFinPactada)) errores.push('Un contrato a término fijo necesita la fecha de terminación pactada.')
    else if (c.fechaFinPactada! <= c.fechaIngreso) errores.push('La terminación pactada debe ser posterior al ingreso.')
  }
  if (c.jornada === 'por_dias' && !(Number.isInteger(c.diasSemana) && c.diasSemana! >= 1 && c.diasSemana! <= 6))
    errores.push('Indica cuántos días a la semana trabaja (1 a 6).')
  if (c.jornada === 'completa' && c.modalidadCotizacion === 'por_semanas')
    errores.push('La cotización por semanas solo aplica a jornadas de tiempo parcial.')
  return errores
}

/** Los campos que no aplican a la jornada o al tipo de contrato se guardan vacíos. */
export function normalizarCondiciones(c: CondicionesContrato): CondicionesContrato {
  const opcional = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)
  return {
    ...c,
    cargo: c.cargo.trim(),
    fechaFinPactada: c.tipoContrato === 'fijo' ? c.fechaFinPactada : null,
    diasSemana: c.jornada === 'por_dias' ? Number(c.diasSemana) : null,
    modalidadCotizacion: c.jornada === 'completa' ? 'mensual' : c.modalidadCotizacion,
    eps: opcional(c.eps),
    afp: opcional(c.afp),
    fondoCesantias: opcional(c.fondoCesantias),
    caja: opcional(c.caja),
    observaciones: opcional(c.observaciones),
  }
}

/** Valida un registro de salario dentro de su contrato. */
export function validarSalario(
  s: DatosSalario,
  contrato: Pick<Contrato, 'fechaIngreso' | 'fechaRetiro'>,
  existentes: Pick<SalarioContrato, 'id' | 'vigenteDesde'>[],
  excluirId?: number,
): string[] {
  const errores: string[] = []
  if (!Number.isInteger(s.valor) || s.valor <= 0) errores.push('El salario debe ser un valor en pesos mayor que cero.')
  if (!fechaValida(s.vigenteDesde)) {
    errores.push('Indica desde cuándo rige el salario.')
    return errores
  }
  if (s.vigenteDesde < contrato.fechaIngreso) errores.push('El salario no puede regir antes del ingreso.')
  if (contrato.fechaRetiro && s.vigenteDesde > contrato.fechaRetiro) errores.push('El salario no puede regir después del retiro.')
  if (existentes.some((e) => e.id !== excluirId && e.vigenteDesde === s.vigenteDesde))
    errores.push('Ya hay un salario que rige desde esa fecha.')
  return errores
}

/** Salario mínimo según la jornada: mensual, la mitad o el valor día. */
export function minimoSegunJornada(jornada: Jornada, smmlv: number): number {
  if (jornada === 'medio_tiempo') return Math.ceil(smmlv / 2)
  if (jornada === 'por_dias') return Math.ceil(smmlv / 30)
  return smmlv
}

/**
 * Avisos que no impiden guardar: salario por debajo del mínimo proporcional o
 * cotización por semanas con un ingreso de un mínimo o más.
 */
export function avisosSalario(
  valor: number,
  contrato: Pick<Contrato, 'jornada' | 'modalidadCotizacion' | 'diasSemana'>,
  smmlv: number | null,
  anio: number,
): string[] {
  if (!smmlv) return [`No hay parámetros del año ${anio}: no se pudo comparar con el salario mínimo.`]
  const avisos: string[] = []
  const minimo = minimoSegunJornada(contrato.jornada, smmlv)
  if (valor < minimo) {
    const unidad = contrato.jornada === 'por_dias' ? 'el valor día mínimo' : contrato.jornada === 'medio_tiempo' ? 'medio salario mínimo' : 'el salario mínimo'
    avisos.push(`Está por debajo de ${unidad} de ${anio} (${formatearPesos(minimo)}).`)
  }
  if (contrato.modalidadCotizacion === 'por_semanas') {
    const mensual = contrato.jornada === 'por_dias' ? Math.round((valor * (contrato.diasSemana ?? 0) * 30) / 7) : valor
    if (mensual >= smmlv) avisos.push('La cotización por semanas aplica cuando el ingreso mensual es menor a un salario mínimo.')
  }
  return avisos
}

// ---------------------------------------------------------------------------
// Historial

export type TipoEventoHistorial = 'ingreso' | 'reingreso' | 'salario' | 'retiro' | 'fin_pactado'

export interface EventoHistorial {
  fecha: string
  tipo: TipoEventoHistorial
  contratoId: number
  titulo: string
  detalle: string
}

export interface ContratoConSalarios extends Contrato {
  salarios: SalarioContrato[]
}

function valorSalario(s: Pick<SalarioContrato, 'valor' | 'tipoSalario'>): string {
  return `${formatearPesos(s.valor)}${s.tipoSalario === 'diario' ? ' por día' : ' mensual'}`
}

/**
 * Línea de tiempo de un empleado con todos sus contratos, del más reciente al
 * más antiguo. Los eventos de un mismo día salen en orden lógico
 * (ingreso → salario → retiro).
 */
export function construirHistorial(contratos: ContratoConSalarios[], hoy = hoyIso()): EventoHistorial[] {
  const eventos: (EventoHistorial & { orden: number })[] = []
  const ordenados = [...contratos].sort((a, b) => a.fechaIngreso.localeCompare(b.fechaIngreso))

  ordenados.forEach((c, i) => {
    const salarios = [...c.salarios].sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde))
    const inicial = salarios[0]
    eventos.push({
      fecha: c.fechaIngreso,
      tipo: i === 0 ? 'ingreso' : 'reingreso',
      contratoId: c.id,
      titulo: i === 0 ? 'Ingreso' : 'Reingreso',
      detalle: [c.cargo, NOMBRES_TIPO_CONTRATO[c.tipoContrato], NOMBRES_JORNADA[c.jornada], inicial ? valorSalario(inicial) : null]
        .filter(Boolean)
        .join(' · '),
      orden: 0,
    })
    salarios.slice(1).forEach((s, j) => {
      const anterior = salarios[j]!
      const cambio = anterior.valor ? ((s.valor - anterior.valor) / anterior.valor) * 100 : 0
      const signo = cambio >= 0 ? '+' : ''
      eventos.push({
        fecha: s.vigenteDesde,
        tipo: 'salario',
        contratoId: c.id,
        titulo: `Cambio de salario: ${NOMBRES_MOTIVO_SALARIO[s.motivo].toLowerCase()}`,
        detalle: `${formatearPesos(anterior.valor)} → ${valorSalario(s)} (${signo}${cambio.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %)`,
        orden: 1,
      })
    })
    if (c.fechaRetiro) {
      eventos.push({
        fecha: c.fechaRetiro,
        tipo: 'retiro',
        contratoId: c.id,
        titulo: 'Retiro',
        detalle: c.motivoRetiro ? NOMBRES_MOTIVO_RETIRO[c.motivoRetiro] : '',
        orden: 2,
      })
    } else if (c.fechaFinPactada && c.fechaFinPactada >= hoy) {
      eventos.push({
        fecha: c.fechaFinPactada,
        tipo: 'fin_pactado',
        contratoId: c.id,
        titulo: 'Terminación pactada',
        detalle: 'Fecha de fin del contrato a término fijo (aún no registrada como retiro)',
        orden: 2,
      })
    }
  })

  return eventos
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.orden - a.orden)
    .map(({ orden: _, ...e }) => e)
}

/** Condiciones para un formulario nuevo; un reingreso parte del contrato anterior. */
export function condicionesIniciales(base?: CondicionesContrato | null, fechaIngreso = hoyIso()): CondicionesContrato {
  if (base) {
    const { fechaIngreso: _, fechaFinPactada: __, observaciones: ___, ...resto } = base
    return { ...resto, fechaIngreso, fechaFinPactada: null, observaciones: null }
  }
  return {
    fechaIngreso,
    tipoContrato: 'indefinido',
    fechaFinPactada: null,
    cargo: '',
    jornada: 'completa',
    diasSemana: null,
    periodicidadPago: 'mensual',
    modalidadCotizacion: 'mensual',
    aportaSalud: true,
    claseRiesgoArl: 'I',
    eps: null,
    afp: null,
    fondoCesantias: null,
    caja: null,
    observaciones: null,
  }
}

/** Extrae las condiciones editables de un contrato guardado. */
export function condicionesDe(c: Contrato): CondicionesContrato {
  return {
    fechaIngreso: c.fechaIngreso,
    tipoContrato: c.tipoContrato,
    fechaFinPactada: c.fechaFinPactada,
    cargo: c.cargo,
    jornada: c.jornada,
    diasSemana: c.diasSemana,
    periodicidadPago: c.periodicidadPago,
    modalidadCotizacion: c.modalidadCotizacion,
    aportaSalud: c.aportaSalud,
    claseRiesgoArl: c.claseRiesgoArl,
    eps: c.eps,
    afp: c.afp,
    fondoCesantias: c.fondoCesantias,
    caja: c.caja,
    observaciones: c.observaciones,
  }
}
