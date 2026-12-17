import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useBaseDatosStore } from '@/core/db/store'
import { mensajeError } from '@/core/utils/errores'
import type { ArchivoDrive } from './drive'
import { diasSinSincronizar, leerEstado, olvidarEstado, type AccionSync, type EstadoSync } from './estado'
import { conectarGoogle, desconectarGoogle, elegirArchivoDrive, tokenVigente } from './google'
import { bajar, crearEnDrive, revisar, subir } from './servicio'

/** Días sin sincronizar a partir de los cuales se recuerda hacerlo. */
export const DIAS_RECORDATORIO = 1

export type ResultadoSync = AccionSync | 'sin_vincular'

export const useSyncStore = defineStore('sync', () => {
  const baseDatos = useBaseDatosStore()
  const estado = ref<EstadoSync | null>(leerEstado())
  const archivo = ref<ArchivoDrive | null>(null)
  /** Hay cambios en los dos lados: el usuario debe elegir cuál conservar. */
  const conflicto = ref(false)
  const conectado = ref(!!tokenVigente())
  const ocupado = ref(false)
  const error = ref('')

  const dias = computed(() => diasSinSincronizar(estado.value))
  const debeRecordar = computed(() => !estado.value || (dias.value ?? 0) >= DIAS_RECORDATORIO)

  async function token(): Promise<string> {
    const t = await conectarGoogle(estado.value?.cuenta)
    conectado.value = true
    return t
  }

  async function trabajar<T>(accion: () => Promise<T>): Promise<T> {
    ocupado.value = true
    error.value = ''
    try {
      return await accion()
    } catch (e) {
      error.value = mensajeError(e)
      conectado.value = !!tokenVigente()
      throw e
    } finally {
      ocupado.value = false
    }
  }

  function conectar() {
    return trabajar(token)
  }

  async function desconectar() {
    await desconectarGoogle()
    conectado.value = false
    archivo.value = null
  }

  /** Recarga la app para que todas las pantallas lean la base nueva. */
  function recargar() {
    location.reload()
  }

  /**
   * Compara con Drive y hace lo que corresponde: sube o baja sola si solo
   * cambió un lado; si cambiaron los dos, deja `conflicto` para que el usuario elija.
   */
  function sincronizar(): Promise<ResultadoSync> {
    return trabajar(async () => {
      const t = await token()
      const r = await revisar(t)
      if (!r) return 'sin_vincular'
      archivo.value = r.archivo
      conflicto.value = r.accion === 'conflicto'
      if (r.accion === 'subir') estado.value = await subir(t, baseDatos.versionEsquema)
      else if (r.accion === 'bajar') {
        estado.value = await bajar(t, r.estado.archivoId, baseDatos.cargarCopia, 'Antes de bajar los cambios de Drive')
        recargar()
      }
      return r.accion
    })
  }

  /** Resuelve un conflicto conservando la base de este dispositivo (se sube y reemplaza la de Drive). */
  function conservarLocal() {
    return trabajar(async () => {
      estado.value = await subir(await token(), baseDatos.versionEsquema, { forzar: true })
      conflicto.value = false
    })
  }

  /** Resuelve un conflicto conservando la de Drive (la local queda como respaldo). */
  function conservarDrive() {
    return trabajar(async () => {
      if (!estado.value) return
      estado.value = await bajar(await token(), estado.value.archivoId, baseDatos.cargarCopia, 'Conflicto: se conservó la versión de Drive')
      conflicto.value = false
      recargar()
    })
  }

  /** Crea en Drive un archivo con la base de este dispositivo. */
  function crear(nombre: string) {
    return trabajar(async () => {
      estado.value = await crearEnDrive(await token(), nombre, baseDatos.versionEsquema)
    })
  }

  /**
   * Elige un archivo de Drive (propio o compartido) y reemplaza la base de este
   * dispositivo por él. Devuelve false si se canceló el selector.
   */
  function usarArchivoDeDrive(): Promise<boolean> {
    return trabajar(async () => {
      const t = await token()
      const elegido = await elegirArchivoDrive(t)
      if (!elegido) return false
      estado.value = await bajar(t, elegido.id, baseDatos.cargarCopia, `Antes de usar "${elegido.nombre}" de Drive`)
      return true
    })
  }

  /** Deja de sincronizar esta base (no borra nada en Drive ni en el dispositivo). */
  function desvincular() {
    olvidarEstado()
    estado.value = null
    archivo.value = null
    conflicto.value = false
  }

  return {
    estado,
    archivo,
    conflicto,
    conectado,
    ocupado,
    error,
    dias,
    debeRecordar,
    conectar,
    desconectar,
    sincronizar,
    conservarLocal,
    conservarDrive,
    crear,
    usarArchivoDeDrive,
    desvincular,
  }
})
