<script setup lang="ts">
import { ref, watch } from 'vue'
import CampoPesos from '@/core/components/CampoPesos.vue'
import { formatearPesos } from '@/core/utils/dinero'

/** Cambiar a mano un valor calculado (o volver al calculado). */
const abierto = defineModel<boolean>({ required: true })
const props = defineProps<{
  concepto: string
  valor: number
  /** Valor del motor si ya se había editado; null si no. */
  valorCalculado: number | null
  guardando?: boolean
  error?: string
}>()
const emit = defineEmits<{ guardar: [valor: number]; restaurar: [] }>()

const nuevo = ref<number | null>(props.valor)
// Al abrir (o si cambia el renglón con el diálogo abierto) se parte del valor actual.
watch([abierto, () => props.valor, () => props.concepto], ([a]) => {
  if (a) nuevo.value = props.valor
})
const calculado = () => props.valorCalculado ?? props.valor
</script>

<template>
  <v-dialog v-model="abierto" max-width="420">
    <v-card :title="`Editar ${concepto}`">
      <v-card-text class="d-flex flex-column ga-3">
        <div class="text-body-medium">
          Valor calculado: <strong>{{ formatearPesos(calculado()) }}</strong>
          <span v-if="valorCalculado != null"> · actual: <strong>{{ formatearPesos(valor) }}</strong></span>
        </div>
        <CampoPesos v-model="nuevo" label="Nuevo valor" autofocus />
        <div class="text-body-small text-medium-emphasis">
          Úsalo solo en casos excepcionales. Los totales se vuelven a sumar, se guarda el valor calculado y el cambio queda en la actividad.
        </div>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn v-if="valorCalculado != null" color="warning" variant="text" :disabled="guardando" @click="emit('restaurar')">Volver al calculado</v-btn>
        <v-spacer />
        <v-btn :disabled="guardando" @click="abierto = false">Cancelar</v-btn>
        <v-btn color="primary" variant="flat" :loading="guardando" :disabled="nuevo === null" @click="nuevo !== null && emit('guardar', nuevo)">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
