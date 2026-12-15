/**
 * Relación entre la base de este dispositivo y su archivo en Google Drive.
 * Se guarda en el navegador (no en la base), porque al bajar la copia de Drive
 * la base se reemplaza.
 */

export interface EstadoSync {
  /** Id del archivo en Drive. */
  archivoId: string
  nombre: string
  /** MD5 del archivo en Drive en la última sincronización (cambia solo si cambia el contenido). */
  md5Remoto: string
  /** Huella de los datos locales en la última sincronización. */
  huellaLocal: string
  /** Fecha (ISO) de la última sincronización. */
  ultimaSync: string
  /** Cuenta de Google con la que se sincronizó, para mostrarla. */
  cuenta: string | null
}

export type AccionSync = 'al_dia' | 'subir' | 'bajar' | 'conflicto'

const CLAVE = 'microempresa.sync'
const CLAVE_DISPOSITIVO = 'microempresa.dispositivo'

export function leerEstado(): EstadoSync | null {
  try {
    const texto = localStorage.getItem(CLAVE)
    return texto ? (JSON.parse(texto) as EstadoSync) : null
  } catch {
    return null
  }
}

export function guardarEstado(e: EstadoSync) {
  localStorage.setItem(CLAVE, JSON.stringify(e))
}

export function olvidarEstado() {
  localStorage.removeItem(CLAVE)
}

/**
 * Qué hacer comparando con la última sincronización: si solo cambió este
 * dispositivo se sube, si solo cambió Drive se baja, y si cambiaron los dos
 * el usuario decide cuál conservar.
 */
export function decidir(anterior: Pick<EstadoSync, 'huellaLocal' | 'md5Remoto'>, actual: { huellaLocal: string; md5Remoto: string }): AccionSync {
  const cambioLocal = anterior.huellaLocal !== actual.huellaLocal
  const cambioRemoto = anterior.md5Remoto !== actual.md5Remoto
  if (cambioLocal && cambioRemoto) return 'conflicto'
  if (cambioLocal) return 'subir'
  if (cambioRemoto) return 'bajar'
  return 'al_dia'
}

/** Días desde la última sincronización (null si nunca). */
export function diasSinSincronizar(e: EstadoSync | null, ahora = new Date()): number | null {
  if (!e) return null
  return Math.floor((ahora.getTime() - new Date(e.ultimaSync).getTime()) / 86_400_000)
}

/** Nombre de este dispositivo, para saber desde dónde se subió cada copia. */
export function nombreDispositivo(): string {
  const guardado = localStorage.getItem(CLAVE_DISPOSITIVO)
  if (guardado) return guardado
  const ua = navigator.userAgent
  const nombre = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Navegador'
  return nombre
}

export function cambiarNombreDispositivo(nombre: string) {
  if (nombre.trim()) localStorage.setItem(CLAVE_DISPOSITIVO, nombre.trim())
  else localStorage.removeItem(CLAVE_DISPOSITIVO)
}
