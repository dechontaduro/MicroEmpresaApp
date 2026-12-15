import { db } from './drizzle'

/**
 * Ejecuta varias escrituras como una sola: si algo falla no queda nada a medias.
 * La base tiene una sola conexión, así que las consultas que se hagan mientras
 * tanto (como el registro de auditoría) también quedan dentro de la transacción.
 */
export function enTransaccion<T>(fn: () => Promise<T>): Promise<T> {
  return db.transaction(() => fn())
}
