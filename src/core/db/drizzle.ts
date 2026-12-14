import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { sqlite } from './cliente'
import type { ValorSql } from './protocolo'
import * as schema from './schema'

/** Instancia de Drizzle que envía cada consulta al worker de SQLite. */
export const db = drizzle(
  async (sql, params, metodo) => {
    const rows = await sqlite.ejecutar(sql, params as ValorSql[], metodo)
    return { rows: rows as never }
  },
  { schema },
)
