/**
 * Cliente mínimo de la API de Google Drive v3 (desde el navegador, con fetch).
 * Con el permiso drive.file la app solo ve los archivos que creó o que el
 * usuario eligió en el selector de Google.
 */

const API = 'https://www.googleapis.com/drive/v3'
const SUBIDA = 'https://www.googleapis.com/upload/drive/v3'
const CAMPOS = 'id,name,md5Checksum,modifiedTime,size,trashed,webViewLink,appProperties,capabilities(canEdit),lastModifyingUser(displayName,emailAddress)'
export const TIPO_SQLITE = 'application/vnd.sqlite3'

export interface ArchivoDrive {
  id: string
  name: string
  md5Checksum?: string
  modifiedTime: string
  size?: string
  trashed?: boolean
  webViewLink?: string
  appProperties?: Record<string, string>
  capabilities?: { canEdit?: boolean }
  lastModifyingUser?: { displayName?: string; emailAddress?: string }
}

export interface CuentaGoogle {
  displayName: string
  emailAddress: string
}

export type MotivoErrorDrive = 'sesion' | 'no_encontrado' | 'permiso' | 'red' | 'otro'

export class ErrorDrive extends Error {
  constructor(
    readonly motivo: MotivoErrorDrive,
    mensaje: string,
  ) {
    super(mensaje)
    this.name = 'ErrorDrive'
  }
}

const MENSAJES: Record<MotivoErrorDrive, string> = {
  sesion: 'La sesión de Google venció. Vuelve a conectar la cuenta.',
  no_encontrado: 'No se encontró el archivo en Drive: puede que lo hayan borrado o que esta cuenta no tenga acceso. Elígelo de nuevo desde Drive.',
  permiso: 'Esta cuenta de Google no tiene permiso para modificar el archivo. Pide al dueño que te lo comparta como editor.',
  red: 'No hay conexión con Google Drive. Revisa el internet e inténtalo de nuevo.',
  otro: 'Google Drive respondió con un error.',
}

async function pedir(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response
  try {
    r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  } catch {
    throw new ErrorDrive('red', MENSAJES.red)
  }
  if (r.ok) return r
  const motivo: MotivoErrorDrive = r.status === 401 ? 'sesion' : r.status === 404 ? 'no_encontrado' : r.status === 403 ? 'permiso' : 'otro'
  let detalle = ''
  try {
    detalle = ((await r.json()) as { error?: { message?: string } }).error?.message ?? ''
  } catch {
    /* sin cuerpo */
  }
  throw new ErrorDrive(motivo, motivo === 'otro' && detalle ? `${MENSAJES.otro} ${detalle}` : MENSAJES[motivo])
}

export async function obtenerCuenta(token: string): Promise<CuentaGoogle> {
  const r = await pedir(token, `${API}/about?fields=user(displayName,emailAddress)`)
  return ((await r.json()) as { user: CuentaGoogle }).user
}

export async function obtenerArchivo(token: string, id: string): Promise<ArchivoDrive> {
  const r = await pedir(token, `${API}/files/${encodeURIComponent(id)}?fields=${CAMPOS}&supportsAllDrives=true`)
  return (await r.json()) as ArchivoDrive
}

export async function descargarArchivo(token: string, id: string): Promise<Uint8Array> {
  const r = await pedir(token, `${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`)
  return new Uint8Array(await r.arrayBuffer())
}

/** Cuerpo multipart/related: metadatos en JSON y luego el contenido del archivo. */
export function cuerpoMultipart(metadatos: object, contenido: Uint8Array, limite: string): Blob {
  return new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadatos)}\r\n`,
    `--${limite}\r\nContent-Type: ${TIPO_SQLITE}\r\n\r\n`,
    contenido as Uint8Array<ArrayBuffer>,
    `\r\n--${limite}--`,
  ])
}

async function enviarArchivo(token: string, url: string, metodo: 'POST' | 'PATCH', metadatos: object, contenido: Uint8Array): Promise<ArchivoDrive> {
  const limite = `microempresa${crypto.randomUUID().replaceAll('-', '')}`
  const r = await pedir(token, url, {
    method: metodo,
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpoMultipart(metadatos, contenido, limite),
  })
  return (await r.json()) as ArchivoDrive
}

/** Crea el archivo en la raíz del Drive del usuario (después se puede mover a cualquier carpeta). */
export function crearArchivo(token: string, nombre: string, contenido: Uint8Array, propiedades: Record<string, string>): Promise<ArchivoDrive> {
  return enviarArchivo(token, `${SUBIDA}/files?uploadType=multipart&supportsAllDrives=true&fields=${CAMPOS}`, 'POST', { name: nombre, mimeType: TIPO_SQLITE, appProperties: propiedades }, contenido)
}

/** Reemplaza el contenido del archivo (Drive guarda las versiones anteriores un tiempo). */
export function actualizarArchivo(token: string, id: string, contenido: Uint8Array, propiedades: Record<string, string>): Promise<ArchivoDrive> {
  return enviarArchivo(token, `${SUBIDA}/files/${encodeURIComponent(id)}?uploadType=multipart&supportsAllDrives=true&fields=${CAMPOS}`, 'PATCH', { appProperties: propiedades }, contenido)
}
