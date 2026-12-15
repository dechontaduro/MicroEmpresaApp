<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { useAuthStore } from '@/modules/auth/store'
import CamposContrato, { type RetiroForm } from '@/modules/contratacion/components/CamposContrato.vue'
import { condicionesIniciales } from '@/modules/contratacion/reglas'
import { incorporarEmpleado } from '@/modules/contratacion/servicio'
import CamposEmpleado, { empleadoVacio } from '../components/CamposEmpleado.vue'

const router = useRouter()
const permitido = useAuthStore().puede('contratacion', 'editar')
const { notificar } = useNotificacion()

const empleado = ref(empleadoVacio())
const condiciones = ref(condicionesIniciales())
const salario = ref<number | null>(null)
const retiro = ref<RetiroForm>({ activo: false, fecha: '', motivo: null })
const valido = ref(false)
const guardando = ref(false)
const error = ref('')

async function guardar() {
  if (!valido.value) return
  error.value = ''
  guardando.value = true
  try {
    const { empleadoId } = await incorporarEmpleado(empleado.value, {
      condiciones: condiciones.value,
      salarioInicial: salario.value ?? 0,
      retiro: retiro.value.activo && retiro.value.motivo ? { fecha: retiro.value.fecha, motivo: retiro.value.motivo } : null,
    })
    notificar('Empleado incorporado')
    router.replace(`/empleados/${empleadoId}`)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-alert v-if="!permitido" type="warning" variant="tonal" text="Para incorporar empleados necesitas permiso de edición en Contratación." />
  <v-form v-else v-model="valido" class="d-flex flex-column ga-4" @submit.prevent="guardar">
    <v-card>
      <v-card-item prepend-icon="mdi-account-outline" title="Datos personales" />
      <v-card-text><CamposEmpleado v-model="empleado" /></v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-file-sign" title="Contrato y salario" />
      <v-card-text>
        <CamposContrato v-model="condiciones" v-model:salario="salario" v-model:retiro="retiro" permitir-retiro />
      </v-card-text>
    </v-card>

    <v-alert v-if="error" type="error" variant="tonal" :text="error" />

    <div class="d-flex justify-end ga-2">
      <v-btn to="/empleados">Cancelar</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!valido">Incorporar</v-btn>
    </div>
  </v-form>
</template>
