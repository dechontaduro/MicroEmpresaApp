/**
 * Sincronización de la base con un archivo de Google Drive.
 *
 * Toda la base viaja como un solo archivo .sqlite3. Cada dispositivo recuerda
 * la huella de sus datos y el MD5 del archivo de Drive de la última
 * sincronización; al sincronizar se compara para saber si hay que subir,
 * bajar o preguntar (si cambiaron los dos lados).
 */
import { sqlite } from '@/core/db/cliente'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import {
  actualizarArchivo,
  crearArchivo,
  descargarArchivo,
  ErrorDrive,
  obtenerArchivo,
  obtenerCuenta,
  type ArchivoDrive,
} from './drive'
import { decidir, guardarEstado, leerEstado, nombreDispositivo, type AccionSync, type EstadoSync } from './estado'
import { olvidarToken } from './google'
import { huellaContenido } from './huella'
import { guardarRespaldo } from './respaldo'

/** Reemplaza la base local por una copia, validando la versión y migrando (lo hace el store de la base). */
export type CargarCopia = (archivo: Blob) => Promise<void>

export interface Revision {
  estado: EstadoSync
  archivo: ArchivoDrive
  accion: AccionSync
}

export class ErrorSync extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorSync'
  }
}

export function huellaLocal(): Promise<string> {
  return huellaContenido(async (sql) => (await sqlite.ejecutar(sql, [], 'all')) as unknown[][])
}

/** Si Drive dice que el token venció, se olvida para pedir uno nuevo la próxima vez. */
async function conDrive<T>(accion: () => Promise<T>): Promise<T> {
  try {
    return await accion()
  } catch (e) {
    if (e instanceof ErrorDrive && e.motivo === 'sesion') olvidarToken()
    throw e
  }
}

function propiedades(versionEsquema: string): Record<string, string> {
  return { app: 'microempresa', esquema: versionEsquema, dispositivo: nombreDispositivo(), subidaEn: new Date().toISOString() }
}

async function cuenta(token: string): Promise<string | null> {
  try {
    return (await obtenerCuenta(token)).emailAddress
  } catch {
    return null
  }
}

/** Compara este dispositivo con Drive. Devuelve null si la base no está vinculada a un archivo. */
export async function revisar(token: string): Promise<Revision | null> {
  const estado = leerEstado()
  if (!estado) return null
  const archivo = await conDrive(() => obtenerArchivo(token, estado.archivoId))
  if (archivo.trashed) throw new ErrorSync('El archivo de Drive está en la papelera. Restáuralo en Drive o vincula otro archivo.')
  const accion = decidir(estado, { huellaLocal: await huellaLocal(), md5Remoto: archivo.md5Checksum ?? '' })
  return { estado, archivo, accion }
}

/** Crea en el Drive del usuario un archivo nuevo con la base de este dispositivo y lo vincula. */
export async function crearEnDrive(token: string, nombre: string, versionEsquema: string): Promise<EstadoSync> {
  await registrarAuditoria({ modulo: 'sync', accion: 'subir', detalle: { nuevo: true, nombre } })
  const huella = await huellaLocal()
  const bytes = await sqlite.exportar()
  const archivo = await conDrive(() => crearArchivo(token, nombre, bytes, propiedades(versionEsquema)))
  const estado: EstadoSync = { archivoId: archivo.id, nombre: archivo.name, md5Remoto: archivo.md5Checksum ?? '', huellaLocal: huella, ultimaSync: new Date().toISOString(), cuenta: await cuenta(token) }
  guardarEstado(estado)
  return estado
}

/**
 * Sube la base de este dispositivo al archivo vinculado. Sin `forzar`, antes
 * revisa que nadie haya subido otra versión desde la última sincronización.
 */
export async function subir(token: string, versionEsquema: string, opciones: { forzar?: boolean } = {}): Promise<EstadoSync> {
  const estado = leerEstado()
  if (!estado) throw new ErrorSync('Esta base no está vinculada a un archivo de Drive.')
  const remoto = await conDrive(() => obtenerArchivo(token, estado.archivoId))
  if (!opciones.forzar && (remoto.md5Checksum ?? '') !== estado.md5Remoto)
    throw new ErrorSync('Alguien subió otra versión a Drive mientras tanto. Sincroniza de nuevo para elegir cuál conservar.')
  if (remoto.capabilities?.canEdit === false) throw new ErrorDrive('permiso', 'Esta cuenta de Google no tiene permiso para modificar el archivo. Pide al dueño que te lo comparta como editor.')
  await registrarAuditoria({ modulo: 'sync', accion: 'subir', detalle: { archivo: estado.nombre, forzado: !!opciones.forzar } })
  const huella = await huellaLocal()
  const bytes = await sqlite.exportar()
  const archivo = await conDrive(() => actualizarArchivo(token, estado.archivoId, bytes, propiedades(versionEsquema)))
  const nuevo: EstadoSync = { ...estado, nombre: archivo.name, md5Remoto: archivo.md5Checksum ?? '', huellaLocal: huella, ultimaSync: new Date().toISOString(), cuenta: (await cuenta(token)) ?? estado.cuenta }
  guardarEstado(nuevo)
  return nuevo
}

/**
 * Reemplaza la base de este dispositivo por la del archivo de Drive y lo deja
 * vinculado. Antes guarda una copia local para poder recuperarla.
 */
export async function bajar(token: string, archivoId: string, cargarCopia: CargarCopia, motivo: string): Promise<EstadoSync> {
  const archivo = await conDrive(() => obtenerArchivo(token, archivoId))
  const bytes = await conDrive(() => descargarArchivo(token, archivoId))
  await guardarRespaldo(await sqlite.exportar(), motivo)
  await cargarCopia(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.sqlite3' }))
  await registrarAuditoria({ modulo: 'sync', accion: 'bajar', detalle: { archivo: archivo.name, de: archivo.lastModifyingUser?.displayName ?? null } })
  const estado: EstadoSync = {
    archivoId: archivo.id,
    nombre: archivo.name,
    md5Remoto: archivo.md5Checksum ?? '',
    huellaLocal: await huellaLocal(),
    ultimaSync: new Date().toISOString(),
    cuenta: await cuenta(token),
  }
  guardarEstado(estado)
  return estado
}
