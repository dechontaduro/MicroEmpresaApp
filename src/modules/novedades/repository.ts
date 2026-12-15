import { and, asc, desc, eq, gte, lte } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import { contratos } from '@/modules/contratacion/schema'
import { empleados } from '@/modules/empleados/schema'
import { novedades, type DatosNovedad, type Novedad } from './schema'

export async function novedadesDeContrato(contratoId: number): Promise<Novedad[]> {
  return db.select().from(novedades).where(eq(novedades.contratoId, contratoId)).orderBy(asc(novedades.fechaInicio)).all()
}

/** Novedades que tocan el rango (por ejemplo, un mes). */
export async function novedadesEntre(desde: string, hasta: string): Promise<Novedad[]> {
  return db
    .select()
    .from(novedades)
    .where(and(lte(novedades.fechaInicio, hasta), gte(novedades.fechaFin, desde)))
    .orderBy(asc(novedades.fechaInicio))
    .all()
}

export interface NovedadConEmpleado extends Novedad {
  empleadoId: number
  nombres: string
  apellidos: string
}

/** Para la lista: novedades que tocan el rango, con el nombre del empleado. */
export async function listarNovedades(desde: string, hasta: string): Promise<NovedadConEmpleado[]> {
  const filas = await db
    .select({ n: novedades, empleadoId: empleados.id, nombres: empleados.nombres, apellidos: empleados.apellidos })
    .from(novedades)
    .innerJoin(contratos, eq(contratos.id, novedades.contratoId))
    .innerJoin(empleados, eq(empleados.id, contratos.empleadoId))
    .where(and(lte(novedades.fechaInicio, hasta), gte(novedades.fechaFin, desde)))
    .orderBy(desc(novedades.fechaInicio))
    .all()
  return filas.map((f) => ({ ...f.n, empleadoId: f.empleadoId, nombres: f.nombres, apellidos: f.apellidos }))
}

export async function obtenerNovedad(id: number): Promise<Novedad | null> {
  return (await db.select().from(novedades).where(eq(novedades.id, id)).get()) ?? null
}

export async function insertarNovedad(d: DatosNovedad): Promise<number> {
  const ahora = ahoraIso()
  const [fila] = await db
    .insert(novedades)
    .values({ ...d, creadoEn: ahora, actualizadoEn: ahora })
    .returning({ id: novedades.id })
  return fila!.id
}

export async function actualizarNovedad(id: number, d: DatosNovedad) {
  await db.update(novedades).set({ ...d, actualizadoEn: ahoraIso() }).where(eq(novedades.id, id))
}

export async function borrarNovedad(id: number) {
  await db.delete(novedades).where(eq(novedades.id, id))
}
