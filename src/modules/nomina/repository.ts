import { and, asc, count, desc, eq, inArray, sql, sum } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import type { LineaNomina, ResultadoNomina } from '@/core/nomina-engine'
import { nominaEmpleados, nominaLineas, nominas, type EstadoNomina, type Nomina, type NominaEmpleado, type NominaLinea } from './schema'

export async function listarNominas(): Promise<Nomina[]> {
  return db.select().from(nominas).orderBy(desc(nominas.anio), desc(nominas.mes)).all()
}

/** La nómina calculada más recientemente (generada o recalculada), o null si no hay. */
export async function ultimaNominaCalculada(): Promise<Nomina | null> {
  return (await db.select().from(nominas).orderBy(desc(nominas.calculadaEn), desc(nominas.id)).limit(1).get()) ?? null
}

export async function obtenerNomina(id: number): Promise<Nomina | null> {
  return (await db.select().from(nominas).where(eq(nominas.id, id)).get()) ?? null
}

export async function buscarNominaMes(anio: number, mes: number): Promise<Nomina | null> {
  return (await db.select().from(nominas).where(and(eq(nominas.anio, anio), eq(nominas.mes, mes))).get()) ?? null
}

export async function insertarNomina(
  anio: number,
  mes: number,
  origen: Nomina['origen'],
  fechas: { primera: string; segunda: string },
  incluyePrima = false,
): Promise<number> {
  const ahora = ahoraIso()
  const [fila] = await db
    .insert(nominas)
    .values({
      anio,
      mes,
      estado: 'borrador',
      origen,
      fechaPagoPrimera: fechas.primera,
      fechaPagoSegunda: fechas.segunda,
      incluyePrima,
      calculadaEn: ahora,
      creadoEn: ahora,
      actualizadoEn: ahora,
    })
    .returning({ id: nominas.id })
  return fila!.id
}

export async function fijarEstado(id: number, estado: EstadoNomina, usuarioId: number | null) {
  const ahora = ahoraIso()
  await db
    .update(nominas)
    .set({
      estado,
      fechaCierre: estado === 'cerrada' ? ahora : null,
      cerradaPor: estado === 'cerrada' ? usuarioId : null,
      actualizadoEn: ahora,
    })
    .where(eq(nominas.id, id))
}

export async function actualizarPagos(id: number, cambios: Partial<Pick<Nomina, 'fechaPagoPrimera' | 'fechaPagoSegunda' | 'primeraPagada' | 'incluyePrima'>>) {
  await db.update(nominas).set({ ...cambios, actualizadoEn: ahoraIso() }).where(eq(nominas.id, id))
}

export async function marcarCalculada(id: number) {
  const ahora = ahoraIso()
  await db.update(nominas).set({ calculadaEn: ahora, actualizadoEn: ahora }).where(eq(nominas.id, id))
}

export async function borrarNomina(id: number) {
  await db.delete(nominas).where(eq(nominas.id, id))
}

export async function empleadosDeNomina(nominaId: number): Promise<NominaEmpleado[]> {
  return db.select().from(nominaEmpleados).where(eq(nominaEmpleados.nominaId, nominaId)).orderBy(asc(nominaEmpleados.nombre)).all()
}

export async function borrarEmpleadosDeNomina(nominaId: number) {
  await db.delete(nominaEmpleados).where(eq(nominaEmpleados.nominaId, nominaId))
}

export interface FilaEmpleadoNomina {
  contratoId: number
  nombre: string
  documento: string
  cargo: string
  periodicidadPago: 'mensual' | 'quincenal'
  diasLaborados: number | null
  resultado: ResultadoNomina | null
  pagoPrimeraQuincena: number
  auxilioPrimeraQuincena: number
  /** Prima del semestre incluida en esta nómina (junio o diciembre). */
  prima: { valor: number; desde: string; hasta: string } | null
  error: string | null
}

export async function insertarEmpleadoNomina(nominaId: number, f: FilaEmpleadoNomina) {
  const r = f.resultado
  const [fila] = await db
    .insert(nominaEmpleados)
    .values({
      nominaId,
      contratoId: f.contratoId,
      nombre: f.nombre,
      documento: f.documento,
      cargo: f.cargo,
      periodicidadPago: f.periodicidadPago,
      diasLaborados: f.diasLaborados,
      desde: r?.desde ?? null,
      hasta: r?.hasta ?? null,
      dias: r?.dias ?? null,
      ibc: r?.ibc ?? null,
      exonerado: r?.exonerado ?? false,
      devengado: r?.totales.devengado ?? 0,
      deducciones: r?.totales.deducciones ?? 0,
      neto: r?.totales.neto ?? 0,
      aportesEmpleador: r?.totales.aportesEmpleador ?? 0,
      provisiones: r?.totales.provisiones ?? 0,
      pagoPrimeraQuincena: f.pagoPrimeraQuincena,
      auxilioPrimeraQuincena: f.auxilioPrimeraQuincena,
      avisos: r?.avisos ?? [],
      error: f.error,
    })
    .returning({ id: nominaEmpleados.id })
  const id = fila!.id
  if (r?.lineas.length) await insertarLineas(id, r.lineas)
  return id
}

async function insertarLineas(nominaEmpleadoId: number, lineas: (LineaNomina & { valorCalculado?: number | null })[]) {
  await db.insert(nominaLineas).values(
    lineas.map((l, orden) => ({
      nominaEmpleadoId,
      orden,
      concepto: l.concepto,
      tipo: l.tipo,
      valor: l.valor,
      valorCalculado: l.valorCalculado ?? null,
      dias: l.dias ?? null,
      base: l.base ?? null,
      porcentaje: l.porcentaje ?? null,
      pagador: l.pagador ?? null,
      explicacion: l.explicacion,
    })),
  )
}

export async function lineasDeEmpleados(ids: number[]): Promise<NominaLinea[]> {
  if (!ids.length) return []
  return db.select().from(nominaLineas).where(inArray(nominaLineas.nominaEmpleadoId, ids)).orderBy(asc(nominaLineas.orden)).all()
}

export async function obtenerEmpleadoNomina(nominaId: number, contratoId: number) {
  return (
    (await db
      .select()
      .from(nominaEmpleados)
      .where(and(eq(nominaEmpleados.nominaId, nominaId), eq(nominaEmpleados.contratoId, contratoId)))
      .get()) ?? null
  )
}

export interface TotalesNominaMes {
  nominaId: number
  empleados: number
  devengado: number
  neto: number
  aportesEmpleador: number
  conError: number
}

/** Totales de cada nómina para la lista de meses. */
export async function totalesPorNomina(): Promise<TotalesNominaMes[]> {
  const filas = await db
    .select({
      nominaId: nominaEmpleados.nominaId,
      empleados: count(),
      devengado: sum(nominaEmpleados.devengado),
      neto: sum(nominaEmpleados.neto),
      aportesEmpleador: sum(nominaEmpleados.aportesEmpleador),
      conError: sql<number>`sum(case when ${nominaEmpleados.error} is not null then 1 else 0 end)`,
    })
    .from(nominaEmpleados)
    .groupBy(nominaEmpleados.nominaId)
    .all()
  return filas.map((f) => ({
    nominaId: f.nominaId,
    empleados: f.empleados,
    devengado: Number(f.devengado ?? 0),
    neto: Number(f.neto ?? 0),
    aportesEmpleador: Number(f.aportesEmpleador ?? 0),
    conError: Number(f.conError ?? 0),
  }))
}

/** Una línea con la fila del empleado a la que pertenece. */
export async function obtenerLineaNomina(id: number): Promise<{ linea: NominaLinea; fila: NominaEmpleado } | null> {
  const r = await db
    .select({ linea: nominaLineas, fila: nominaEmpleados })
    .from(nominaLineas)
    .innerJoin(nominaEmpleados, eq(nominaLineas.nominaEmpleadoId, nominaEmpleados.id))
    .where(eq(nominaLineas.id, id))
    .get()
  return r ?? null
}

export async function actualizarValorLinea(id: number, valor: number, valorCalculado: number | null) {
  await db.update(nominaLineas).set({ valor, valorCalculado }).where(eq(nominaLineas.id, id))
}

export async function actualizarTotalesEmpleado(
  id: number,
  t: Pick<NominaEmpleado, 'devengado' | 'deducciones' | 'neto' | 'aportesEmpleador' | 'provisiones' | 'pagoPrimeraQuincena' | 'auxilioPrimeraQuincena'>,
) {
  await db.update(nominaEmpleados).set(t).where(eq(nominaEmpleados.id, id))
}
