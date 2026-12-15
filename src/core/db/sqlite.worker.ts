import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { Database, SqlValue, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { InfoBase, Respuesta, Sentencia, SolicitudConId, ValorSql } from './protocolo'

const ARCHIVO_BASE = '/microempresa.sqlite3'

let db: Database | null = null
let info: InfoBase | null = null
let sqlite3: Sqlite3Static | null = null
let pool: Awaited<ReturnType<Sqlite3Static['installOpfsSAHPoolVfs']>> | null = null

async function iniciar(): Promise<InfoBase> {
  if (db && info) return info
  sqlite3 = await sqlite3InitModule()
  try {
    // "opfs-sahpool" guarda la base en el almacenamiento privado del sitio y no
    // necesita cabeceras COOP/COEP en el servidor.
    pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'microempresa-pool' })
    db = new pool.OpfsSAHPoolDb(ARCHIVO_BASE)
    info = { versionSqlite: sqlite3.version.libVersion, persistente: true }
  } catch (e) {
    db = new sqlite3.oo1.DB(':memory:', 'c')
    info = {
      versionSqlite: sqlite3.version.libVersion,
      persistente: false,
      motivoNoPersistente: e instanceof Error ? e.message : String(e),
    }
  }
  db.exec('PRAGMA foreign_keys = ON')
  return info
}

function base(): Database {
  if (!db) throw new Error('La base de datos no se ha iniciado')
  return db
}

function filas(sql: string, params: ValorSql[]): SqlValue[][] {
  return base().exec({
    sql,
    bind: params.length ? (params as SqlValue[]) : undefined,
    rowMode: 'array',
    returnValue: 'resultRows',
  }) as SqlValue[][]
}

const CABECERA_SQLITE = 'SQLite format 3\u0000'

function esArchivoSqlite(bytes: Uint8Array): boolean {
  return bytes.length >= 512 && new TextDecoder().decode(bytes.subarray(0, 16)) === CABECERA_SQLITE
}

async function reemplazarArchivo(bytes: Uint8Array) {
  base().close()
  db = null
  await pool!.importDb(ARCHIVO_BASE, bytes)
  db = new pool!.OpfsSAHPoolDb(ARCHIVO_BASE)
  db.exec('PRAGMA foreign_keys = ON')
}

/**
 * Reemplaza la base por el archivo recibido. Si no es una base válida de la app,
 * restaura la anterior y lanza un error.
 */
async function importar(bytes: Uint8Array) {
  if (!pool || !sqlite3) throw new Error('Cargar una copia requiere el almacenamiento local del navegador.')
  if (!esArchivoSqlite(bytes)) throw new Error('El archivo no es una base de datos SQLite.')
  const respaldo = sqlite3.capi.sqlite3_js_db_export(base())
  try {
    await reemplazarArchivo(bytes)
    const chequeo = filas('PRAGMA quick_check', [])
    if (chequeo[0]?.[0] !== 'ok') throw new Error('El archivo está dañado.')
    const tabla = filas("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__migraciones'", [])
    if (!tabla.length) throw new Error('El archivo no es una base de datos de MicroEmpresa.')
  } catch (e) {
    await reemplazarArchivo(respaldo)
    throw e
  }
}

function ejecutarLote(sentencias: Sentencia[]): void {
  base().transaction(() => {
    for (const s of sentencias) filas(s.sql, s.params ?? [])
  })
}

async function atender(msg: SolicitudConId): Promise<unknown> {
  switch (msg.tipo) {
    case 'iniciar':
      return iniciar()
    case 'ejecutar': {
      const resultado = filas(msg.sql, msg.params)
      if (msg.metodo === 'run') return []
      if (msg.metodo === 'get') return resultado[0]
      return resultado
    }
    case 'lote':
      ejecutarLote(msg.sentencias)
      return null
    case 'exportar':
      return sqlite3!.capi.sqlite3_js_db_export(base())
    case 'importar':
      await importar(msg.bytes)
      return null
  }
}

self.addEventListener('message', async (evento: MessageEvent<SolicitudConId>) => {
  const msg = evento.data
  let respuesta: Respuesta
  try {
    respuesta = { id: msg.id, ok: true, resultado: await atender(msg) }
  } catch (e) {
    respuesta = { id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  ;(self as unknown as { postMessage(m: Respuesta): void }).postMessage(respuesta)
})
