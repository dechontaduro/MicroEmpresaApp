/** Mensajes entre la app y el Web Worker que ejecuta SQLite. */

export type ValorSql = string | number | null | bigint | Uint8Array

/** Igual que los métodos del driver `sqlite-proxy` de Drizzle. */
export type MetodoConsulta = 'run' | 'all' | 'values' | 'get'

export interface Sentencia {
  sql: string
  params?: ValorSql[]
}

export interface InfoBase {
  versionSqlite: string
  /** true = guardada en el almacenamiento privado del navegador (OPFS); false = solo en memoria. */
  persistente: boolean
  motivoNoPersistente?: string
}

export type Solicitud =
  | { tipo: 'iniciar' }
  | { tipo: 'ejecutar'; sql: string; params: ValorSql[]; metodo: MetodoConsulta }
  | { tipo: 'lote'; sentencias: Sentencia[] }
  | { tipo: 'exportar' }
  | { tipo: 'importar'; bytes: Uint8Array }

export type SolicitudConId = Solicitud & { id: number }

export type Respuesta =
  | { id: number; ok: true; resultado: unknown }
  | { id: number; ok: false; error: string }
