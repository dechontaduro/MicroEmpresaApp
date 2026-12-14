import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Empresa } from './schema'
import { guardarEmpresa, obtenerEmpresa } from './repository'

/** Datos de la empresa, usados en varias pantallas (tipo de persona, nombre). */
export const useEmpresaStore = defineStore('empresa', () => {
  const empresa = ref<Empresa | null>(null)
  const cargada = ref(false)

  async function cargar() {
    empresa.value = await obtenerEmpresa()
    cargada.value = true
  }

  async function guardar(datos: Parameters<typeof guardarEmpresa>[0]) {
    await guardarEmpresa(datos)
    await cargar()
  }

  return { empresa, cargada, cargar, guardar }
})
