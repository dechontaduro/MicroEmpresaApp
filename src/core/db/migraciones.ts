/**
 * Aplicación de migraciones SQL generadas por drizzle-kit (carpeta /drizzle).
 * No depende del navegador para poder probarse con Vitest.
 */

export interface Migracion {
  /** Nombre del archivo, p. ej. `0000_inicial.sql`. Define el orden. */
  nombre: string
  sql: string
}

export interface EjecutorMigraciones {
  consultar(sql: string): Promise<unknown[][]>
  /** Ejecuta todas las sentencias en una sola transacción. */
  ejecutarLote(sentencias: string[]): Promise<void>
}

export const TABLA_MIGRACIONES = '__migraciones'

export function dividirSentencias(sql: string): string[] {
  return sql
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean)
}

function textoSql(valor: string): string {
  return `'${valor.replace(/'/g, "''")}'`
}

/** Aplica las migraciones pendientes en orden y devuelve sus nombres. */
export async function aplicarMigraciones(
  ejecutor: EjecutorMigraciones,
  migraciones: Migracion[],
): Promise<string[]> {
  await ejecutor.ejecutarLote([
    `CREATE TABLE IF NOT EXISTS ${TABLA_MIGRACIONES} (nombre TEXT PRIMARY KEY NOT NULL, aplicada_en TEXT NOT NULL)`,
  ])
  const filas = await ejecutor.consultar(`SELECT nombre FROM ${TABLA_MIGRACIONES}`)
  const aplicadas = new Set(filas.map((f) => String(f[0])))

  const pendientes = [...migraciones]
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
    .filter((m) => !aplicadas.has(m.nombre))

  for (const m of pendientes) {
    await ejecutor.ejecutarLote([
      ...dividirSentencias(m.sql),
      `INSERT INTO ${TABLA_MIGRACIONES} (nombre, aplicada_en) VALUES (${textoSql(m.nombre)}, datetime('now'))`,
    ])
  }
  return pendientes.map((m) => m.nombre)
}

/** Versión del esquema = nombre de la última migración conocida. */
export function versionEsquema(migraciones: Migracion[]): string {
  return [...migraciones].sort((a, b) => a.nombre.localeCompare(b.nombre)).at(-1)?.nombre ?? ''
}
