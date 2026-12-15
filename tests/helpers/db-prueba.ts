import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import * as schema from '@/core/db/schema'
import { aplicarMigraciones, dividirSentencias, type Migracion } from '@/core/db/migraciones'

const carpeta = join(import.meta.dirname, '..', '..', 'drizzle')

export function leerMigraciones(): Migracion[] {
  return readdirSync(carpeta)
    .filter((f) => f.endsWith('.sql'))
    .map((nombre) => ({ nombre, sql: readFileSync(join(carpeta, nombre), 'utf8') }))
}

/** Base SQLite en memoria con las migraciones aplicadas y una instancia de Drizzle igual a la de la app. */
export async function crearBasePrueba() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  await aplicarMigraciones(
    {
      consultar: async (sql) => sqlite.prepare(sql).all().map((f) => Object.values(f)),
      ejecutarLote: async (sentencias) => {
        sqlite.exec('BEGIN')
        try {
          for (const s of sentencias) for (const parte of dividirSentencias(s)) sqlite.exec(parte)
          sqlite.exec('COMMIT')
        } catch (e) {
          sqlite.exec('ROLLBACK')
          throw e
        }
      },
    },
    leerMigraciones(),
  )

  const db = drizzle(
    async (sql, params, metodo) => {
      const stmt = sqlite.prepare(sql)
      stmt.setReturnArrays(true)
      const p = params as SQLInputValue[]
      if (metodo === 'run') {
        // Las sentencias con RETURNING devuelven filas aunque Drizzle use "run".
        return { rows: /returning/i.test(sql) ? (stmt.all(...p) as never) : (stmt.run(...p), []) }
      }
      if (metodo === 'get') return { rows: stmt.get(...p) as never }
      return { rows: stmt.all(...p) as never }
    },
    { schema },
  )
  return { sqlite, db }
}
