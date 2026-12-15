import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sqlite } from './cliente'
import { aplicarMigraciones, versionEsquema as calcularVersion, TABLA_MIGRACIONES, type EjecutorMigraciones } from './migraciones'
import { migracionesApp } from './migraciones-app'

type EstadoBase = 'inicial' | 'cargando' | 'lista' | 'error'

const ejecutor: EjecutorMigraciones = {
  consultar: async (sql) => (await sqlite.ejecutar(sql, [], 'all')) as unknown[][],
  ejecutarLote: (sentencias) => sqlite.lote(sentencias.map((sql) => ({ sql }))),
}

export const useBaseDatosStore = defineStore('baseDatos', () => {
  const estado = ref<EstadoBase>('inicial')
  const error = ref('')
  const versionSqlite = ref('')
  const persistente = ref(false)
  const motivoNoPersistente = ref('')
  /** Resultado de navigator.storage.persist(): el navegador no borrará los datos por falta de espacio. */
  const almacenamientoProtegido = ref<boolean | null>(null)
  const versionEsquema = ref('')
  const migracionesAplicadas = ref<string[]>([])
  let promesaInicio: Promise<void> | null = null

  async function abrir() {
    estado.value = 'cargando'
    error.value = ''
    try {
      const info = await sqlite.iniciar()
      versionSqlite.value = info.versionSqlite
      persistente.value = info.persistente
      motivoNoPersistente.value = info.motivoNoPersistente ?? ''
      migracionesAplicadas.value = await aplicarMigraciones(ejecutor, migracionesApp)
      versionEsquema.value = calcularVersion(migracionesApp)
      almacenamientoProtegido.value = await solicitarAlmacenamientoPersistente()
      estado.value = 'lista'
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      estado.value = 'error'
      promesaInicio = null
    }
  }

  /** Abre la base una sola vez; las llamadas siguientes esperan la misma apertura. */
  function iniciar(): Promise<void> {
    promesaInicio ??= abrir()
    return promesaInicio
  }

  /** Descarga una copia del archivo .sqlite (respaldo manual mientras llega la sincronización con Drive). */
  async function descargarCopia() {
    const bytes = await sqlite.exportar()
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.sqlite3' })
    const fecha = new Date().toISOString().slice(0, 10)
    const enlace = document.createElement('a')
    enlace.href = URL.createObjectURL(blob)
    enlace.download = `microempresa-${fecha}.sqlite3`
    enlace.click()
    URL.revokeObjectURL(enlace.href)
  }

  /**
   * Reemplaza la base local por una copia (archivo .sqlite3). Rechaza copias de
   * una versión más nueva de la app y aplica las migraciones pendientes. Si algo
   * falla, deja la base como estaba.
   */
  async function cargarCopia(archivo: Blob) {
    const bytes = new Uint8Array(await archivo.arrayBuffer())
    const respaldo = await sqlite.exportar()
    await sqlite.importar(bytes)
    try {
      const filas = (await sqlite.ejecutar(`SELECT nombre FROM ${TABLA_MIGRACIONES}`, [], 'all')) as unknown[][]
      const conocidas = new Set(migracionesApp.map((m) => m.nombre))
      if (filas.some((f) => !conocidas.has(String(f[0]))))
        throw new Error('La copia es de una versión más nueva de la app. Actualiza la app e inténtalo de nuevo.')
      migracionesAplicadas.value = await aplicarMigraciones(ejecutor, migracionesApp)
    } catch (e) {
      await sqlite.importar(respaldo)
      throw e
    }
  }

  return {
    estado,
    error,
    versionSqlite,
    persistente,
    motivoNoPersistente,
    almacenamientoProtegido,
    versionEsquema,
    migracionesAplicadas,
    iniciar,
    descargarCopia,
    cargarCopia,
  }
})

async function solicitarAlmacenamientoPersistente(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  try {
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return null
  }
}
