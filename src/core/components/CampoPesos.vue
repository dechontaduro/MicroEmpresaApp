<script setup lang="ts">
import { ref, watch } from 'vue'

/** Campo de valor en pesos enteros: muestra separador de miles y guarda un número. */
const valor = defineModel<number | null>({ required: true })
defineProps<{ label: string; hint?: string; rules?: ((v: string) => true | string)[]; disabled?: boolean }>()

const formato = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const mostrar = (v: number | null) => (v == null || Number.isNaN(v) ? '' : formato.format(v))
const texto = ref(mostrar(valor.value))

watch(valor, (v) => {
  if (v !== leer(texto.value)) texto.value = mostrar(v)
})

function leer(t: string): number | null {
  const digitos = t.replace(/\D/g, '')
  return digitos ? Number(digitos) : null
}

function alEscribir(t: string) {
  const n = leer(t)
  valor.value = n
  texto.value = mostrar(n)
}
</script>

<template>
  <v-text-field
    :model-value="texto"
    :label="label"
    :hint="hint"
    :persistent-hint="!!hint"
    :rules="rules"
    :disabled="disabled"
    prefix="$"
    inputmode="numeric"
    @update:model-value="alEscribir"
  />
</template>
