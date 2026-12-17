import { and, asc, desc, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import type { PagoPrestacion, ResultadoLiquidacion } from '@/core/nomina-engine'
import { nominaEmpleados, nominas } from '@/modules/nomina/schema'
import {
  liquidacionLineas,
  liquidaciones,
  pagosPrestaciones,
  type Liquidacion,
  type LiquidacionLinea,
  type PagoPrestacionRegistro,
} from './schema'

export async function listarLiquidaciones(): Promise<Liquidacion[]> {
  return db.select().from(liquidaciones).orderBy(desc(liquidaciones.creadaEn), desc(liquidaciones.id)).all()
}

export async function liquidacionesDeContrato(contratoId: number): Promise<Liquidacion[]> {
  return db.select().from(liquidaciones).where(eq(liquidaciones.contratoId, contratoId)).orderBy(desc(liquidaciones.hasta), desc(liquidaciones.id)).all()
}

export async function obtenerLiquidacion(id: number): Promise<Liquidacion | null> {
  return (await db.select().from(liquidaciones).where(eq(liquidaciones.id, id)).get()) ?? null
}

export async function lineasDeLiquidacion(id: number): Promise<LiquidacionLinea[]> {
  return db.select().from(liquidacionLineas).where(eq(liquidacionLineas.liquidacionId, id)).orderBy(asc(liquidacionLineas.orden)).all()
}

/** La oficial vigente del contrato en el año, si existe. */
export async function oficialDelAnio(contratoId: number, anio: number): Promise<Liquidacion | null> {
  return (
    (await db
      .select()
      .from(liquidaciones)
      .where(and(eq(liquidaciones.contratoId, contratoId), eq(liquidaciones.anio, anio), eq(liquidaciones.estado, 'oficial')))
      .get()) ?? null
  )
}

export async function ultimaVersion(contratoId: number, anio: number): Promise<number> {
  const filas = await db
    .select({ version: liquidaciones.version })
    .from(liquidaciones)
    .where(and(eq(liquidaciones.contratoId, contratoId), eq(liquidaciones.anio, anio), isNotNull(liquidaciones.version)))
    .all()
  return filas.reduce((m, f) => Math.max(m, f.version ?? 0), 0)
}

export interface DatosNuevaLiquidacion {
  contratoId: number
  tipo: Liquidacion['tipo']
  salarioDesde: string | null
  incluir: Liquidacion['incluir']
  estado: Liquidacion['estado']
  version: number | null
  origen: Liquidacion['origen']
  nombre: string
  documento: string
  cargo: string
  nota: string | null
  creadaPor: number | null
}

export async function insertarLiquidacion(d: DatosNuevaLiquidacion, r: ResultadoLiquidacion): Promise<number> {
  const fila = await db
    .insert(liquidaciones)
    .values({
      ...d,
      anio: Number(r.hasta.slice(0, 4)),
      desde: r.desde,
      hasta: r.hasta,
      dias: r.dias,
      diasVacacionesPendientes: r.diasVacacionesPendientes,
      devengado: r.totales.devengado,
      deducciones: r.totales.deducciones,
      neto: r.totales.neto,
      aportesEmpleador: r.totales.aportesEmpleador,
      avisos: r.avisos,
      creadaEn: ahoraIso(),
    })
    .returning({ id: liquidaciones.id })
    .get()
  await insertarLineasLiquidacion(fila.id, r.lineas)
  return fila.id
}

type LineaParaGuardar = ResultadoLiquidacion['lineas'][number] & { valorCalculado?: number | null }

async function insertarLineasLiquidacion(liquidacionId: number, lineas: LineaParaGuardar[]) {
  let orden = 0
  for (const l of lineas)
    await db.insert(liquidacionLineas).values({
      liquidacionId,
      orden: orden++,
      concepto: l.concepto,
      tipo: l.tipo,
      valor: l.valor,
      valorCalculado: l.valorCalculado ?? null,
      dias: l.dias ?? null,
      base: l.base ?? null,
      periodo: l.periodo ?? null,
      desde: l.desde ?? null,
      hasta: l.hasta ?? null,
      descontado: l.descontado ?? null,
      explicacion: l.explicacion,
    })
}

/** Reemplaza el cálculo guardado de una liquidación (líneas, totales y avisos). */
export async function reemplazarCalculo(id: number, r: ResultadoLiquidacion) {
  await db.delete(liquidacionLineas).where(eq(liquidacionLineas.liquidacionId, id))
  await insertarLineasLiquidacion(id, r.lineas)
  await db
    .update(liquidaciones)
    .set({
      dias: r.dias,
      diasVacacionesPendientes: r.diasVacacionesPendientes,
      devengado: r.totales.devengado,
      deducciones: r.totales.deducciones,
      neto: r.totales.neto,
      aportesEmpleador: r.totales.aportesEmpleador,
      avisos: r.avisos,
    })
    .where(eq(liquidaciones.id, id))
}

export async function obtenerLineaLiquidacion(id: number): Promise<LiquidacionLinea | null> {
  return (await db.select().from(liquidacionLineas).where(eq(liquidacionLineas.id, id)).get()) ?? null
}

export async function actualizarValorLineaLiquidacion(id: number, valor: number, valorCalculado: number | null) {
  await db.update(liquidacionLineas).set({ valor, valorCalculado }).where(eq(liquidacionLineas.id, id))
}

export async function actualizarTotalesLiquidacion(id: number, t: Pick<Liquidacion, 'devengado' | 'deducciones' | 'neto' | 'aportesEmpleador'>) {
  await db.update(liquidaciones).set(t).where(eq(liquidaciones.id, id))
}

/** Convierte una simulación en la oficial del año. */
export async function marcarOficial(id: number, version: number) {
  await db.update(liquidaciones).set({ estado: 'oficial', version }).where(eq(liquidaciones.id, id))
}

export async function marcarReemplazada(id: number) {
  await db.update(liquidaciones).set({ estado: 'reemplazada', reemplazadaEn: ahoraIso() }).where(eq(liquidaciones.id, id))
}

export async function borrarLiquidacion(id: number) {
  await db.delete(liquidaciones).where(eq(liquidaciones.id, id))
}

export async function contarLiquidacionesDeContrato(contratoId: number): Promise<number> {
  return (await db.select({ id: liquidaciones.id }).from(liquidaciones).where(eq(liquidaciones.contratoId, contratoId)).all()).length
}

// --- Pagos de prestaciones

export async function pagosDeContrato(contratoId: number): Promise<PagoPrestacionRegistro[]> {
  return db.select().from(pagosPrestaciones).where(eq(pagosPrestaciones.contratoId, contratoId)).orderBy(desc(pagosPrestaciones.hasta), asc(pagosPrestaciones.concepto)).all()
}

/** Pagos para descontar, sin los de una liquidación (la que se va a reemplazar). */
export async function pagosParaDescontar(contratoId: number, sinLiquidacion: number | null): Promise<PagoPrestacion[]> {
  const filas = await db.select().from(pagosPrestaciones).where(eq(pagosPrestaciones.contratoId, contratoId)).all()
  return filas
    .filter((p) => sinLiquidacion === null || p.liquidacionId !== sinLiquidacion)
    .map((p) => ({ concepto: p.concepto, desde: p.desde, hasta: p.hasta, valor: p.valor, dias: p.dias }))
}

export async function insertarPago(p: Omit<PagoPrestacionRegistro, 'id' | 'creadoEn'>): Promise<number> {
  const fila = await db.insert(pagosPrestaciones).values({ ...p, creadoEn: ahoraIso() }).returning({ id: pagosPrestaciones.id }).get()
  return fila.id
}

export async function obtenerPago(id: number): Promise<PagoPrestacionRegistro | null> {
  return (await db.select().from(pagosPrestaciones).where(eq(pagosPrestaciones.id, id)).get()) ?? null
}

export async function borrarPago(id: number) {
  await db.delete(pagosPrestaciones).where(eq(pagosPrestaciones.id, id))
}

export async function borrarPagosDeLiquidacion(liquidacionId: number) {
  await db.delete(pagosPrestaciones).where(eq(pagosPrestaciones.liquidacionId, liquidacionId))
}

/** Pagos de prima de varios contratos que tocan el período (p. ej. un semestre). */
export async function pagosDePrima(contratoIds: number[], desde: string, hasta: string): Promise<PagoPrestacionRegistro[]> {
  if (!contratoIds.length) return []
  return db
    .select()
    .from(pagosPrestaciones)
    .where(and(inArray(pagosPrestaciones.contratoId, contratoIds), eq(pagosPrestaciones.concepto, 'prima'), lte(pagosPrestaciones.desde, hasta), gte(pagosPrestaciones.hasta, desde)))
    .orderBy(asc(pagosPrestaciones.desde))
    .all()
}

export async function borrarPagosDeNomina(nominaId: number) {
  await db.delete(pagosPrestaciones).where(eq(pagosPrestaciones.nominaId, nominaId))
}

export async function fijarFechaPagosDeNomina(nominaId: number, fechaPago: string) {
  await db.update(pagosPrestaciones).set({ fechaPago }).where(eq(pagosPrestaciones.nominaId, nominaId))
}

export async function contarPagosDeContrato(contratoId: number): Promise<number> {
  return (await db.select({ id: pagosPrestaciones.id }).from(pagosPrestaciones).where(eq(pagosPrestaciones.contratoId, contratoId)).all()).length
}

// --- Datos de las nóminas

/** Días trabajados (jornada por días) que quedaron en las nóminas, por mes `AAAA-MM`. */
export async function diasLaboradosEnNominas(contratoId: number): Promise<Record<string, number>> {
  const filas = await db
    .select({ anio: nominas.anio, mes: nominas.mes, dias: nominaEmpleados.diasLaborados })
    .from(nominaEmpleados)
    .innerJoin(nominas, eq(nominas.id, nominaEmpleados.nominaId))
    .where(and(eq(nominaEmpleados.contratoId, contratoId), isNotNull(nominaEmpleados.diasLaborados)))
    .all()
  return Object.fromEntries(filas.map((f) => [`${f.anio}-${String(f.mes).padStart(2, '0')}`, f.dias!]))
}

/** Último mes con nómina cerrada que incluyó el contrato (`AAAA-MM`), o null. */
export async function ultimoMesPagado(contratoId: number): Promise<string | null> {
  const filas = await db
    .select({ anio: nominas.anio, mes: nominas.mes })
    .from(nominaEmpleados)
    .innerJoin(nominas, eq(nominas.id, nominaEmpleados.nominaId))
    .where(and(eq(nominaEmpleados.contratoId, contratoId), eq(nominas.estado, 'cerrada'), isNotNull(nominaEmpleados.desde)))
    .all()
  const claves = filas.map((f) => `${f.anio}-${String(f.mes).padStart(2, '0')}`).sort()
  return claves.at(-1) ?? null
}
