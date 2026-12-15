/**
 * Huella del contenido de la base: un SHA-256 de los datos de todas las tablas.
 * Sirve para saber si la base de este dispositivo cambió desde la última
 * sincronización. No cuenta lo que se escribe solo por abrir la app o ingresar
 * (auditoría, último ingreso, intentos fallidos): ver datos no es un cambio.
 */

export type Consultar = (sql: string) => Promise<unknown[][]>

const TABLAS_EXCLUIDAS = new Set(['auditoria', '__migraciones'])
const COLUMNAS_EXCLUIDAS: Record<string, string[]> = {
  usuarios: ['intentos_fallidos', 'bloqueado_hasta', 'ultimo_ingreso'],
}

const id = (nombre: string) => `"${nombre.replaceAll('"', '""')}"`

export async function huellaContenido(consultar: Consultar): Promise<string> {
  const tablas = (await consultar("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
    .map((f) => String(f[0]))
    .filter((t) => !TABLAS_EXCLUIDAS.has(t))
  const partes: string[] = []
  for (const tabla of tablas) {
    const excluidas = COLUMNAS_EXCLUIDAS[tabla] ?? []
    const columnas = (await consultar(`PRAGMA table_info(${id(tabla)})`)).map((f) => String(f[1])).filter((c) => !excluidas.includes(c))
    if (!columnas.length) continue
    const lista = columnas.map(id).join(', ')
    const filas = await consultar(`SELECT ${lista} FROM ${id(tabla)} ORDER BY ${lista}`)
    partes.push(JSON.stringify([tabla, columnas, filas], (_, v) => (typeof v === 'bigint' ? Number(v) : v)))
  }
  return sha256(partes.join('\n'))
}

export async function sha256(texto: string): Promise<string> {
  const datos = new TextEncoder().encode(texto)
  const hash = await crypto.subtle.digest('SHA-256', datos)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
