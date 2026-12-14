import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sqlite } from './cliente'
import { aplicarMigraciones, versionEsquema as calcularVersion } from './migraciones'
import { migracionesApp } from './migraciones-app'

type EstadoBase = 'inicial' | 'cargando' | 'lista' | 'error'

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

  async function iniciar() {
    if (estado.value === 'cargando' || estado.value === 'lista') return
    estado.value = 'cargando'
    error.value = ''
    try {
      const info = await sqlite.iniciar()
      versionSqlite.value = info.versionSqlite
      persistente.value = info.persistente
      motivoNoPersistente.value = info.motivoNoPersistente ?? ''

      migracionesAplicadas.value = await aplicarMigraciones(
        {
          consultar: async (sql) => (await sqlite.ejecutar(sql, [], 'all')) as unknown[][],
          ejecutarLote: (sentencias) => sqlite.lote(sentencias.map((sql) => ({ sql }))),
        },
        migracionesApp,
      )
      versionEsquema.value = calcularVersion(migracionesApp)
      almacenamientoProtegido.value = await solicitarAlmacenamientoPersistente()
      estado.value = 'lista'
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      estado.value = 'error'
    }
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
