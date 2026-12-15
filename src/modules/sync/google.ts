/**
 * Ingreso con Google (Google Identity Services) y selector de archivos de
 * Drive (Google Picker). Los scripts de Google se cargan solo cuando se usan.
 *
 * Configuración (no son secretos; se restringen en Google Cloud a los
 * dominios de la app):
 * - VITE_GOOGLE_CLIENT_ID: id del cliente OAuth de tipo "Aplicación web".
 * - VITE_GOOGLE_API_KEY y VITE_GOOGLE_APP_ID (número del proyecto): para el
 *   selector de archivos, necesario para abrir una base que otra persona compartió.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const google: any
declare const gapi: any

const ALCANCE = 'https://www.googleapis.com/auth/drive.file'
const CLAVE_TOKEN = 'microempresa.google'

export const configGoogle = {
  clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
  apiKey: (import.meta.env.VITE_GOOGLE_API_KEY as string | undefined) ?? '',
  appId: (import.meta.env.VITE_GOOGLE_APP_ID as string | undefined) ?? '',
}

/** La sincronización solo está disponible si la app se compiló con el id de cliente de Google. */
export const googleConfigurado = !!configGoogle.clientId
/** El selector de archivos necesita además la clave de API y el número del proyecto. */
export const selectorDisponible = googleConfigurado && !!configGoogle.apiKey && !!configGoogle.appId

const scripts = new Map<string, Promise<void>>()
function cargarScript(src: string): Promise<void> {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise<void>((resolver, rechazar) => {
      const s = document.createElement('script')
      s.src = src
      s.async = true
      s.onload = () => resolver()
      s.onerror = () => {
        scripts.delete(src)
        rechazar(new Error('No se pudo cargar el servicio de Google. Revisa la conexión a internet.'))
      }
      document.head.appendChild(s)
    })
    scripts.set(src, p)
  }
  return p
}

interface TokenGuardado {
  valor: string
  expira: number
}

// El token dura una hora; se guarda en la sesión del navegador para no pedirlo en cada recarga.
let token: TokenGuardado | null = (() => {
  try {
    const t = JSON.parse(sessionStorage.getItem(CLAVE_TOKEN) ?? 'null') as TokenGuardado | null
    return t && t.expira > Date.now() ? t : null
  } catch {
    return null
  }
})()

/** Token vigente sin abrir ninguna ventana, o null. */
export function tokenVigente(): string | null {
  return token && token.expira > Date.now() + 60_000 ? token.valor : null
}

/**
 * Pide (si hace falta) permiso a Google y devuelve el token de acceso. Abre una
 * ventana de Google, así que se debe llamar desde un clic. `cuenta` sugiere la
 * cuenta con la que se sincronizó antes.
 */
export async function conectarGoogle(cuenta?: string | null): Promise<string> {
  const vigente = tokenVigente()
  if (vigente) return vigente
  if (!googleConfigurado) throw new Error('La sincronización con Google Drive no está configurada en esta instalación.')
  await cargarScript('https://accounts.google.com/gsi/client')
  const respuesta = await new Promise<{ access_token: string; expires_in: number }>((resolver, rechazar) => {
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: configGoogle.clientId,
      scope: ALCANCE,
      hint: cuenta ?? undefined,
      callback: (r: { access_token?: string; expires_in?: number; error?: string; error_description?: string }) =>
        r.access_token ? resolver({ access_token: r.access_token, expires_in: r.expires_in ?? 3600 }) : rechazar(new Error(r.error_description || 'Google no dio el permiso.')),
      error_callback: (e: { type?: string }) =>
        rechazar(new Error(e.type === 'popup_closed' ? 'Se cerró la ventana de Google sin conectar la cuenta.' : e.type === 'popup_failed_to_open' ? 'El navegador bloqueó la ventana de Google: permite las ventanas emergentes para este sitio.' : 'No se pudo conectar con Google.')),
    })
    cliente.requestAccessToken({ prompt: '' })
  })
  token = { valor: respuesta.access_token, expira: Date.now() + respuesta.expires_in * 1000 }
  sessionStorage.setItem(CLAVE_TOKEN, JSON.stringify(token))
  return token.valor
}

/** Olvida el token y, si se puede, revoca el permiso dado a la app. */
export async function desconectarGoogle(): Promise<void> {
  const actual = token?.valor
  token = null
  sessionStorage.removeItem(CLAVE_TOKEN)
  if (actual && typeof google !== 'undefined') await new Promise<void>((r) => google.accounts.oauth2.revoke(actual, () => r()))
}

/** Invalida el token guardado (p. ej. si Drive respondió que venció). */
export function olvidarToken() {
  token = null
  sessionStorage.removeItem(CLAVE_TOKEN)
}

/** Abre el selector de Google Drive para elegir un archivo. Devuelve su id y nombre, o null si se canceló. */
export async function elegirArchivoDrive(tokenAcceso: string): Promise<{ id: string; nombre: string } | null> {
  if (!selectorDisponible) throw new Error('El selector de archivos de Drive no está configurado en esta instalación.')
  await cargarScript('https://apis.google.com/js/api.js')
  await new Promise<void>((r) => gapi.load('picker', () => r()))
  return new Promise((resolver) => {
    const propios = new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(true).setOwnedByMe(true).setMode(google.picker.DocsViewMode.LIST)
    const compartidos = new google.picker.DocsView(google.picker.ViewId.DOCS).setOwnedByMe(false).setMode(google.picker.DocsViewMode.LIST)
    const selector = new google.picker.PickerBuilder()
      .setTitle('Elige la base de MicroEmpresa (.sqlite3)')
      .setLocale('es')
      .addView(propios)
      .addView(compartidos)
      .enableFeature(google.picker.Feature.SUPPORT_DRIVES)
      .setOAuthToken(tokenAcceso)
      .setDeveloperKey(configGoogle.apiKey)
      .setAppId(configGoogle.appId)
      .setCallback((datos: any) => {
        const accion = datos[google.picker.Response.ACTION]
        if (accion === google.picker.Action.PICKED) {
          const doc = datos[google.picker.Response.DOCUMENTS][0]
          resolver({ id: doc[google.picker.Document.ID], nombre: doc[google.picker.Document.NAME] })
        } else if (accion === google.picker.Action.CANCEL) resolver(null)
      })
      .build()
    selector.setVisible(true)
  })
}
