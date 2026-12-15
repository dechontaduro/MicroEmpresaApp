import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'
import { huellaContenido } from '@/modules/sync/huella'
import { decidir, diasSinSincronizar } from '@/modules/sync/estado'
import { cuerpoMultipart, ErrorDrive, obtenerArchivo } from '@/modules/sync/drive'

async function base() {
  const { sqlite } = await crearBasePrueba()
  const consultar = async (sql: string) => sqlite.prepare(sql).all().map((f) => Object.values(f))
  const hoy = '2026-01-01T00:00:00.000Z'
  sqlite.exec(`INSERT INTO roles (nombre) VALUES ('Prueba')`)
  sqlite.exec(`INSERT INTO usuarios (nombre, usuario, hash_clave, rol_id, creado_en, actualizado_en) VALUES ('Ana', 'ana', 'x', (SELECT id FROM roles WHERE nombre = 'Prueba'), '${hoy}', '${hoy}')`)
  return { sqlite, huella: () => huellaContenido(consultar) }
}

describe('huella del contenido', () => {
  it('es estable y cambia cuando cambian los datos', async () => {
    const { sqlite, huella } = await base()
    const h1 = await huella()
    expect(await huella()).toBe(h1)
    expect(h1).toMatch(/^[0-9a-f]{64}$/)
    sqlite.exec(`INSERT INTO empresa (id, nombre, tipo_documento, documento, tipo_persona, actualizado_en) VALUES (1, 'Biocafé', 'NIT', '900', 'natural', '2026-01-01')`)
    expect(await huella()).not.toBe(h1)
  })

  it('no cuenta lo que se escribe solo por ingresar (auditoría, último ingreso, intentos)', async () => {
    const { sqlite, huella } = await base()
    const antes = await huella()
    sqlite.exec(`INSERT INTO auditoria (fecha, modulo, accion) VALUES ('2026-01-02', 'auth', 'ingreso')`)
    sqlite.exec(`UPDATE usuarios SET ultimo_ingreso = '2026-01-02', intentos_fallidos = 2, bloqueado_hasta = '2026-01-03'`)
    expect(await huella()).toBe(antes)
    // Cambiar el nombre del usuario sí es un cambio.
    sqlite.exec(`UPDATE usuarios SET nombre = 'Ana María'`)
    expect(await huella()).not.toBe(antes)
  })
})

describe('qué hacer al sincronizar', () => {
  const ultima = { huellaLocal: 'L1', md5Remoto: 'R1' }
  it.each([
    ['L1', 'R1', 'al_dia'],
    ['L2', 'R1', 'subir'],
    ['L1', 'R2', 'bajar'],
    ['L2', 'R2', 'conflicto'],
  ] as const)('local %s, Drive %s → %s', (huellaLocal, md5Remoto, accion) => {
    expect(decidir(ultima, { huellaLocal, md5Remoto })).toBe(accion)
  })

  it('cuenta los días sin sincronizar', () => {
    const e = { archivoId: 'a', nombre: 'b', md5Remoto: '', huellaLocal: '', ultimaSync: '2026-12-10T10:00:00Z', cuenta: null }
    expect(diasSinSincronizar(e, new Date('2026-12-15T09:00:00Z'))).toBe(4)
    expect(diasSinSincronizar(null)).toBeNull()
  })
})

describe('cliente de Drive', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('arma el cuerpo multipart con los metadatos y el archivo', async () => {
    const cuerpo = cuerpoMultipart({ name: 'base.sqlite3' }, new TextEncoder().encode('SQLite'), 'LIM')
    const texto = await cuerpo.text()
    expect(texto).toBe('--LIM\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"base.sqlite3"}\r\n--LIM\r\nContent-Type: application/vnd.sqlite3\r\n\r\nSQLite\r\n--LIM--')
  })

  it('traduce los errores de Drive', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    await expect(obtenerArchivo('t', 'x')).rejects.toMatchObject({ motivo: 'sesion' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    await expect(obtenerArchivo('t', 'x')).rejects.toMatchObject({ motivo: 'no_encontrado' })
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(obtenerArchivo('t', 'x')).rejects.toBeInstanceOf(ErrorDrive)
  })

  it('envía el token y pide solo los campos necesarios', async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: 'x', name: 'base.sqlite3', md5Checksum: 'abc', modifiedTime: '2026-12-15T00:00:00Z' }))
    vi.stubGlobal('fetch', fetchMock)
    const a = await obtenerArchivo('TOKEN', 'x')
    expect(a.md5Checksum).toBe('abc')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/files/x?fields=')
    expect(url).toContain('md5Checksum')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer TOKEN')
  })
})
