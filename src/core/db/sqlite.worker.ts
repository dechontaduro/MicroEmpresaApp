/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { Database, SqlValue } from '@sqlite.org/sqlite-wasm'
import type { InfoBase, Respuesta, Sentencia, SolicitudConId, ValorSql } from './protocolo'

const ARCHIVO_BASE = '/microempresa.sqlite3'

let db: Database | null = null
let info: InfoBase | null = null

async function iniciar(): Promise<InfoBase> {
  if (db && info) return info
  const sqlite3 = await sqlite3InitModule()
  try {
    // "opfs-sahpool" guarda la base en el almacenamiento privado del sitio y no
    // necesita cabeceras COOP/COEP en el servidor.
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'microempresa-pool' })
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
    case 'exportar': {
      const sqlite3 = await sqlite3InitModule()
      return sqlite3.capi.sqlite3_js_db_export(base())
    }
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
