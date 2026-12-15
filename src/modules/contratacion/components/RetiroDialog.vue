<script setup lang="ts">
import { ref, watch } from 'vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { hoyIso } from '@/core/utils/fechas'
import { NOMBRES_MOTIVO_RETIRO, type ContratoConSalarios } from '../reglas'
import { MOTIVOS_RETIRO, type MotivoRetiro } from '../schema'
import { registrarRetiro } from '../servicio'

const abierto = defineModel<boolean>({ required: true })
const props = defineProps<{ contrato: ContratoConSalarios; nombre: string }>()
const emit = defineEmits<{ guardado: [] }>()
const { notificar } = useNotificacion()

const motivos = MOTIVOS_RETIRO.map((m) => ({ title: NOMBRES_MOTIVO_RETIRO[m], value: m }))
const fecha = ref(hoyIso())
const motivo = ref<MotivoRetiro | null>(null)
const error = ref('')
const guardando = ref(false)

watch(abierto, (v) => {
  if (!v) return
  // Un contrato a término fijo sugiere su fecha pactada.
  fecha.value = props.contrato.fechaFinPactada ?? hoyIso()
  motivo.value = props.contrato.fechaFinPactada ? 'terminacion_contrato' : null
  error.value = ''
})

async function guardar() {
  if (!motivo.value) return
  error.value = ''
  guardando.value = true
  try {
    await registrarRetiro(props.contrato.id, { fecha: fecha.value, motivo: motivo.value })
    notificar('Retiro registrado. Ya puedes hacer la liquidación final.')
    abierto.value = false
    emit('guardado')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-dialog v-model="abierto" max-width="480">
    <v-card :title="`Retiro de ${nombre}`">
      <v-card-text class="d-flex flex-column ga-2">
        <v-text-field v-model="fecha" label="Último día de trabajo" type="date" />
        <v-select v-model="motivo" :items="motivos" label="Motivo" />
        <v-alert type="info" variant="tonal" density="compact">
          La liquidación final (cesantías, prima, vacaciones…) se generará en el módulo de Liquidaciones.
        </v-alert>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="abierto = false">Cancelar</v-btn>
        <v-btn color="error" variant="flat" :loading="guardando" :disabled="!fecha || !motivo" @click="guardar">Registrar retiro</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
