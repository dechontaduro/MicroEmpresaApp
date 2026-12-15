<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import CamposEmpleado from '../components/CamposEmpleado.vue'
import { obtenerEmpleado } from '../repository'
import type { DatosEmpleado } from '../schema'
import { editarEmpleado } from '../servicio'

const props = defineProps<{ id: number }>()
const router = useRouter()
const { notificar } = useNotificacion()

const datos = ref<DatosEmpleado | null>(null)
const noEncontrado = ref(false)
const valido = ref(false)
const guardando = ref(false)
const error = ref('')

onMounted(async () => {
  const e = await obtenerEmpleado(props.id)
  if (!e) {
    noEncontrado.value = true
    return
  }
  const { id: _, creadoEn: __, actualizadoEn: ___, ...resto } = e
  datos.value = { ...resto, tipoCuenta: resto.tipoCuenta ?? 'ahorros' }
})

async function guardar() {
  if (!valido.value || !datos.value) return
  error.value = ''
  guardando.value = true
  try {
    await editarEmpleado(props.id, datos.value)
    notificar('Datos actualizados')
    router.replace(`/empleados/${props.id}`)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-alert v-if="noEncontrado" type="warning" variant="tonal" text="El empleado no existe.">
    <template #append><v-btn to="/empleados">Volver</v-btn></template>
  </v-alert>
  <v-form v-else-if="datos" v-model="valido" @submit.prevent="guardar">
    <v-card>
      <v-card-text><CamposEmpleado v-model="datos" /></v-card-text>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" class="mx-4" />
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn :to="`/empleados/${id}`">Cancelar</v-btn>
        <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!valido">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-form>
</template>
