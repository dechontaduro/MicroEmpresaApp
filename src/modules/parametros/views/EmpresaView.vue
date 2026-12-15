<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { useAuthStore } from '@/modules/auth/store'
import CamposEmpresa, { empresaDesdeForm, empresaFormVacia } from '../components/CamposEmpresa.vue'
import { useEmpresaStore } from '../store'

const empresaStore = useEmpresaStore()
const auth = useAuthStore()
const router = useRouter()
const { notificar } = useNotificacion()

const formValido = ref(false)
const guardando = ref(false)
const datos = ref(empresaFormVacia())
const auxilioPrimera = ref(true)
const puedeEditar = auth.puede('parametros', 'editar')

onMounted(async () => {
  await empresaStore.cargar()
  const e = empresaStore.empresa
  if (e) {
    datos.value = {
      nombre: e.nombre,
      tipoDocumento: e.tipoDocumento,
      documento: e.documento,
      tipoPersona: e.tipoPersona,
      direccion: e.direccion ?? '',
      telefono: e.telefono ?? '',
      correo: e.correo ?? '',
    }
    auxilioPrimera.value = e.auxilioPrimeraQuincena
  }
})

async function guardar() {
  if (!formValido.value) return
  guardando.value = true
  try {
    await empresaStore.guardar({ ...empresaDesdeForm(datos.value), auxilioPrimeraQuincena: auxilioPrimera.value })
    notificar('Datos de la empresa guardados')
    router.push('/parametros')
  } catch (e) {
    notificar(`No se pudo guardar: ${mensajeError(e)}`, 'error')
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-form v-model="formValido" :disabled="!puedeEditar" @submit.prevent="guardar">
    <v-card>
      <v-card-text>
        <CamposEmpresa v-model="datos" />
        <div class="text-title-small mt-4 mb-1">Pago por quincenas</div>
        <v-radio-group v-model="auxilioPrimera" hide-details>
          <v-radio :value="true" label="El auxilio de transporte se reparte entre las dos quincenas" />
          <v-radio :value="false" label="El auxilio de transporte se paga todo en la segunda quincena" />
        </v-radio-group>
        <div class="text-body-small text-medium-emphasis mt-1">
          Aplica a los empleados con pago quincenal. Para nóminas ya calculadas, usa Recalcular; si la primera quincena ya se marcó como pagada, no cambia.
        </div>
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn to="/parametros">{{ puedeEditar ? 'Cancelar' : 'Volver' }}</v-btn>
        <v-btn v-if="puedeEditar" type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!formValido">
          Guardar
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-form>
</template>
