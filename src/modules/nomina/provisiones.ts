/**
 * Provisiones acumuladas de un año: lo que se ha ido apartando cada mes en
 * las nóminas para cesantías, intereses, prima y vacaciones, frente a lo que
 * ya se pagó de esas prestaciones en el mismo año.
 */
import { and, desc, eq, gte, lte } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { pagosPrestaciones } from '../liquidaciones/schema'
import { nominaEmpleados, nominaLineas, nominas, type EstadoNomina } from './schema'

export const CONCEPTOS_PROVISION = ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones'] as const
export type ConceptoProvision = (typeof CONCEPTOS_PROVISION)[number]

export const NOMBRES_PROVISION: Record<ConceptoProvision, string> = {
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses',
  prima: 'Prima',
  vacaciones: 'Vacaciones',
}

export interface MontoProvision {
  provisionado: number
  pagado: number
}

export type MontosPorConcepto = Record<ConceptoProvision, MontoProvision>

export interface ProvisionEmpleado {
  contratoId: number
  nombre: string
  conceptos: MontosPorConcepto
}

export interface ProvisionesAnio {
  anio: number
  /** Meses con nómina en el año, en orden. */
  meses: { mes: number; estado: EstadoNomina }[]
  empleados: ProvisionEmpleado[]
  totales: MontosPorConcepto
}

/** Línea de provisión de una nómina (el concepto de vacaciones se llama distinto en la nómina). */
export interface LineaProvision {
  contratoId: number
  nombre: string
  mes: number
  concepto: string
  valor: number
}

export interface PagoDelAnio {
  contratoId: number
  concepto: string
  valor: number
}

const conceptoDeLinea = (c: string): ConceptoProvision | null =>
  c === 'vacaciones_provision' ? 'vacaciones' : (CONCEPTOS_PROVISION as readonly string[]).includes(c) ? (c as ConceptoProvision) : null

export function montosVacios(): MontosPorConcepto {
  return Object.fromEntries(CONCEPTOS_PROVISION.map((c) => [c, { provisionado: 0, pagado: 0 }])) as MontosPorConcepto
}

export const totalProvisionado = (m: MontosPorConcepto) => CONCEPTOS_PROVISION.reduce((s, c) => s + m[c].provisionado, 0)
export const totalPagado = (m: MontosPorConcepto) => CONCEPTOS_PROVISION.reduce((s, c) => s + m[c].pagado, 0)

/**
 * Suma por empleado y concepto. Solo cuenta los pagos de empleados que
 * tienen provisiones en el año. El nombre es el de la nómina más reciente.
 */
export function agruparProvisiones(lineas: LineaProvision[], pagos: PagoDelAnio[]): Pick<ProvisionesAnio, 'empleados' | 'totales'> {
  const porContrato = new Map<number, ProvisionEmpleado & { mes: number }>()
  const totales = montosVacios()
  for (const l of lineas) {
    const concepto = conceptoDeLinea(l.concepto)
    if (!concepto) continue
    let e = porContrato.get(l.contratoId)
    if (!e) porContrato.set(l.contratoId, (e = { contratoId: l.contratoId, nombre: l.nombre, mes: l.mes, conceptos: montosVacios() }))
    if (l.mes > e.mes) Object.assign(e, { nombre: l.nombre, mes: l.mes })
    e.conceptos[concepto].provisionado += l.valor
    totales[concepto].provisionado += l.valor
  }
  for (const p of pagos) {
    const e = porContrato.get(p.contratoId)
    const concepto = conceptoDeLinea(p.concepto)
    if (!e || !concepto) continue
    e.conceptos[concepto].pagado += p.valor
    totales[concepto].pagado += p.valor
  }
  const empleados = [...porContrato.values()]
    .map(({ contratoId, nombre, conceptos }) => ({ contratoId, nombre, conceptos }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  return { empleados, totales }
}

/** Año de la nómina más reciente (normalmente el actual), o null si no hay nóminas. */
export async function anioUltimaNomina(): Promise<number | null> {
  const n = await db.select({ anio: nominas.anio }).from(nominas).orderBy(desc(nominas.anio), desc(nominas.mes)).limit(1).get()
  return n?.anio ?? null
}

/**
 * Provisiones de todas las nóminas del año (cerradas y en borrador) y los
 * pagos de prestaciones cuyo periodo termina en ese año.
 */
export async function provisionesDelAnio(anio: number): Promise<ProvisionesAnio> {
  const [meses, lineas, pagos] = await Promise.all([
    db.select({ mes: nominas.mes, estado: nominas.estado }).from(nominas).where(eq(nominas.anio, anio)).orderBy(nominas.mes).all(),
    db
      .select({ contratoId: nominaEmpleados.contratoId, nombre: nominaEmpleados.nombre, mes: nominas.mes, concepto: nominaLineas.concepto, valor: nominaLineas.valor })
      .from(nominaLineas)
      .innerJoin(nominaEmpleados, eq(nominaLineas.nominaEmpleadoId, nominaEmpleados.id))
      .innerJoin(nominas, eq(nominaEmpleados.nominaId, nominas.id))
      .where(and(eq(nominas.anio, anio), eq(nominaLineas.tipo, 'provision')))
      .all(),
    db
      .select({ contratoId: pagosPrestaciones.contratoId, concepto: pagosPrestaciones.concepto, valor: pagosPrestaciones.valor })
      .from(pagosPrestaciones)
      .where(and(gte(pagosPrestaciones.hasta, `${anio}-01-01`), lte(pagosPrestaciones.hasta, `${anio}-12-31`)))
      .all(),
  ])
  return { anio, meses, ...agruparProvisiones(lineas, pagos) }
}
