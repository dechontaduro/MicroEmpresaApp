/**
 * Meses con nómina cerrada. Lo que cambie el cálculo de un mes cerrado
 * (novedades, salarios, fechas de contrato) se bloquea hasta reabrirlo.
 */
import { and, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ErrorNegocio } from '@/core/utils/errores'
import { nominaEmpleados, nominas } from './schema'

export const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function nombreMes(anio: number, mes: number): string {
  return `${NOMBRES_MES[mes - 1]} ${anio}`
}

const clave = (fecha: string) => Number(fecha.slice(0, 4)) * 100 + Number(fecha.slice(5, 7))
const claveNomina = sql<number>`${nominas.anio} * 100 + ${nominas.mes}`

/**
 * Meses cerrados entre dos fechas (`hasta` null = sin fin). Con `contratoId`
 * solo cuentan los meses en los que ese contrato está en la nómina.
 */
export async function mesesCerrados(contratoId: number | null, desde: string, hasta: string | null) {
  const condiciones = [eq(nominas.estado, 'cerrada'), gte(claveNomina, clave(desde))]
  if (hasta) condiciones.push(lte(claveNomina, clave(hasta)))
  const consulta = db.select({ anio: nominas.anio, mes: nominas.mes }).from(nominas)
  const filas = contratoId
    ? await consulta
        .innerJoin(nominaEmpleados, and(eq(nominaEmpleados.nominaId, nominas.id), eq(nominaEmpleados.contratoId, contratoId)))
        .where(and(...condiciones))
        .all()
    : await consulta.where(and(...condiciones)).all()
  return filas.sort((a, b) => a.anio - b.anio || a.mes - b.mes)
}

/** Lanza un error si el cambio toca algún mes con nómina cerrada. */
export async function exigirMesesAbiertos(contratoId: number | null, desde: string, hasta: string | null) {
  const cerrados = await mesesCerrados(contratoId, desde, hasta)
  if (!cerrados.length) return
  const lista = cerrados.map((m) => nombreMes(m.anio, m.mes))
  const texto = lista.length === 1 ? `La nómina de ${lista[0]} está cerrada` : `Las nóminas de ${lista.join(', ')} están cerradas`
  throw new ErrorNegocio(`${texto}: este cambio la afectaría. Reábrela para hacerlo.`)
}
