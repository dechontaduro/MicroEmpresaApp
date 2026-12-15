/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Id del cliente OAuth de Google (sincronización con Drive). */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Clave de API de Google, para el selector de archivos de Drive. */
  readonly VITE_GOOGLE_API_KEY?: string
  /** Número del proyecto de Google Cloud, para el selector de archivos. */
  readonly VITE_GOOGLE_APP_ID?: string
}
