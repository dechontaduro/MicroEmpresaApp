import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { aplicarIconoPestana } from './icono'
import type { Empresa } from './schema'
import { guardarEmpresa, obtenerEmpresa } from './repository'

/** Datos de la empresa, usados en varias pantallas (tipo de persona, nombre). */
export const useEmpresaStore = defineStore('empresa', () => {
  const empresa = ref<Empresa | null>(null)
  const cargada = ref(false)
  watch(() => empresa.value?.logo, (logo) => aplicarIconoPestana(logo))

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
