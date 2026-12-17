<script setup lang="ts">
import { formatearPesos } from '@/core/utils/dinero'

/**
 * Un renglón de un cálculo (nómina o liquidación): concepto y valor. Si el
 * valor se editó a mano lo indica con el calculado; con `editable` muestra el
 * lápiz para cambiarlo.
 */
defineProps<{
  etiqueta: string
  valor: number
  signo?: string
  /** Valor del motor si se editó a mano; null o undefined si no. */
  valorCalculado?: number | null
  editable?: boolean
  detalle?: string | null
}>()
defineEmits<{ editar: [] }>()
</script>

<template>
  <div class="py-1">
    <div class="d-flex justify-space-between align-center ga-2">
      <span>{{ etiqueta }}</span>
      <span class="d-flex align-center text-no-wrap">
        <v-icon v-if="valorCalculado != null" size="16" color="warning" class="mr-1 d-print-none" title="Editado a mano">mdi-pencil-circle</v-icon>
        {{ signo }}{{ formatearPesos(valor) }}
        <v-btn
          v-if="editable"
          icon="mdi-pencil-outline"
          size="x-small"
          variant="text"
          density="comfortable"
          class="ml-1 d-print-none"
          :title="`Editar ${etiqueta}`"
          @click="$emit('editar')"
        />
      </span>
    </div>
    <div v-if="valorCalculado != null" class="text-body-small text-warning d-print-none">Editado a mano · calculado {{ formatearPesos(valorCalculado) }}</div>
    <slot />
    <div v-if="detalle" class="text-body-small text-medium-emphasis">{{ detalle }}</div>
  </div>
</template>
