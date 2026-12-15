import { and, asc, eq, ne } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import { empleados, type DatosEmpleado, type Empleado } from './schema'

export async function listarEmpleados(): Promise<Empleado[]> {
  return db.select().from(empleados).orderBy(asc(empleados.nombres), asc(empleados.apellidos)).all()
}

export async function obtenerEmpleado(id: number): Promise<Empleado | null> {
  return (await db.select().from(empleados).where(eq(empleados.id, id)).get()) ?? null
}

export async function buscarPorDocumento(tipo: Empleado['tipoDocumento'], documento: string, excluirId?: number) {
  const condiciones = [eq(empleados.tipoDocumento, tipo), eq(empleados.documento, documento)]
  if (excluirId) condiciones.push(ne(empleados.id, excluirId))
  return (await db.select().from(empleados).where(and(...condiciones)).get()) ?? null
}

export async function insertarEmpleado(datos: DatosEmpleado): Promise<number> {
  const ahora = ahoraIso()
  const [fila] = await db
    .insert(empleados)
    .values({ ...datos, creadoEn: ahora, actualizadoEn: ahora })
    .returning({ id: empleados.id })
  return fila!.id
}

export async function actualizarEmpleado(id: number, datos: DatosEmpleado) {
  await db.update(empleados).set({ ...datos, actualizadoEn: ahoraIso() }).where(eq(empleados.id, id))
}

export async function borrarEmpleado(id: number) {
  await db.delete(empleados).where(eq(empleados.id, id))
}
