<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha } from '@/core/utils/fechas'
import { obtenerEmpleado } from '@/modules/empleados/repository'
import { nombreCompleto } from '@/modules/empleados/validaciones'
import CamposContrato, { type RetiroForm } from '../components/CamposContrato.vue'
import { contratosDeEmpleado, obtenerContrato } from '../repository'
import { condicionesDe, condicionesIniciales } from '../reglas'
import type { CondicionesContrato } from '../schema'
import { crearContrato, editarContrato } from '../servicio'

/** Con `empleadoId`: contrato nuevo (reingreso o anterior). Con `contratoId`: edición. */
const props = defineProps<{ empleadoId?: number; contratoId?: number }>()
const route = useRoute()
const router = useRouter()
const { notificar } = useNotificacion()

const esEdicion = computed(() => props.contratoId !== undefined)
const esAnterior = computed(() => route.query.anterior === '1')
const idEmpleado = ref<number | null>(props.empleadoId ?? null)
const nombre = ref('')
const aviso = ref('')
const condiciones = ref<CondicionesContrato | null>(null)
const salario = ref<number | null>(null)
const retiro = ref<RetiroForm>({ activo: false, fecha: '', motivo: null })
const noEncontrado = ref(false)
const valido = ref(false)
const guardando = ref(false)
const error = ref('')

onMounted(async () => {
  if (esEdicion.value) {
    const c = await obtenerContrato(props.contratoId!)
    if (!c) {
      noEncontrado.value = true
      return
    }
    idEmpleado.value = c.empleadoId
    condiciones.value = condicionesDe(c)
    salario.value = c.salarios[0]?.valor ?? null
    if (c.salarios.length > 1)
      aviso.value = 'El salario de este formulario es el inicial. Los ajustes posteriores se manejan desde la ficha del contrato.'
  } else {
    const anteriores = await contratosDeEmpleado(props.empleadoId!)
    const ultimo = anteriores.at(-1)
    if (esAnterior.value) {
      retiro.value.activo = true
      condiciones.value = condicionesIniciales(ultimo ? condicionesDe(ultimo) : null, '')
    } else {
      condiciones.value = condicionesIniciales(ultimo ? condicionesDe(ultimo) : null)
      if (ultimo?.fechaRetiro)
        aviso.value = `Último retiro: ${formatearFecha(ultimo.fechaRetiro)}. El nuevo contrato copia las condiciones del anterior; revisa el salario y las fechas.`
    }
  }
  const e = await obtenerEmpleado(idEmpleado.value!)
  if (!e) noEncontrado.value = true
  else nombre.value = nombreCompleto(e)
})

async function guardar() {
  if (!valido.value || !condiciones.value) return
  error.value = ''
  guardando.value = true
  try {
    if (esEdicion.value) {
      await editarContrato(props.contratoId!, condiciones.value, salario.value ?? 0)
      notificar('Contrato actualizado')
    } else {
      await crearContrato(props.empleadoId!, {
        condiciones: condiciones.value,
        salarioInicial: salario.value ?? 0,
        retiro: retiro.value.activo && retiro.value.motivo ? { fecha: retiro.value.fecha, motivo: retiro.value.motivo } : null,
      })
      notificar(esAnterior.value ? 'Contrato anterior cargado' : 'Contrato creado')
    }
    router.replace(`/empleados/${idEmpleado.value}`)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-alert v-if="noEncontrado" type="warning" variant="tonal" text="No se encontró el contrato o el empleado.">
    <template #append><v-btn to="/empleados">Volver</v-btn></template>
  </v-alert>

  <v-form v-else-if="condiciones" v-model="valido" @submit.prevent="guardar">
    <v-card>
      <v-card-item
        :prepend-icon="esEdicion ? 'mdi-pencil-outline' : 'mdi-file-sign'"
        :title="esEdicion ? 'Editar contrato' : esAnterior ? 'Contrato anterior' : 'Nuevo contrato'"
        :subtitle="nombre"
      />
      <v-card-text class="d-flex flex-column ga-3">
        <v-alert v-if="aviso" type="info" variant="tonal" density="compact" :text="aviso" />
        <CamposContrato v-model="condiciones" v-model:salario="salario" v-model:retiro="retiro" :permitir-retiro="!esEdicion" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn :to="`/empleados/${idEmpleado}`">Cancelar</v-btn>
        <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!valido">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-form>
</template>
