import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { aplicarMigraciones, type EjecutorMigraciones, type Migracion } from '@/core/db/migraciones'

const carpeta = join(import.meta.dirname, '..', 'drizzle')
const migraciones: Migracion[] = readdirSync(carpeta)
  .filter((f) => f.endsWith('.sql'))
  .map((nombre) => ({ nombre, sql: readFileSync(join(carpeta, nombre), 'utf8') }))

function ejecutor(db: DatabaseSync): EjecutorMigraciones {
  return {
    consultar: async (sql) => db.prepare(sql).all().map((fila) => Object.values(fila)),
    ejecutarLote: async (sentencias) => {
      db.exec('BEGIN')
      try {
        for (const s of sentencias) db.exec(s)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}

describe('migraciones', () => {
  it('crea las tablas en una base vacía y no repite migraciones', async () => {
    const db = new DatabaseSync(':memory:')
    const primera = await aplicarMigraciones(ejecutor(db), migraciones)
    expect(primera).toEqual(migraciones.map((m) => m.nombre).sort())

    const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
    expect(tablas).toEqual(expect.arrayContaining(['empresa', 'parametros_anuales', '__migraciones']))

    const segunda = await aplicarMigraciones(ejecutor(db), migraciones)
    expect(segunda).toEqual([])
  })

  it('revierte una migración que falla sin dejarla registrada', async () => {
    const db = new DatabaseSync(':memory:')
    const mala: Migracion = { nombre: '9999_mala.sql', sql: 'CREATE TABLE x (a);\n--> statement-breakpoint\nSELEC 1' }
    await expect(aplicarMigraciones(ejecutor(db), [mala])).rejects.toThrow()
    const registradas = db.prepare('SELECT COUNT(*) AS n FROM __migraciones').get()
    expect(registradas?.n).toBe(0)
    const tablaX = db.prepare("SELECT name FROM sqlite_master WHERE name = 'x'").get()
    expect(tablaX).toBeUndefined()
  })
})
