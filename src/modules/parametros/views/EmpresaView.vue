<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { useAuthStore } from '@/modules/auth/store'
import CamposEmpresa, { empresaDesdeForm, empresaFormVacia } from '../components/CamposEmpresa.vue'
import { prepararIcono, TIPOS_ICONO, urlIcono } from '../icono'
import { useEmpresaStore } from '../store'

const empresaStore = useEmpresaStore()
const auth = useAuthStore()
const router = useRouter()
const { notificar } = useNotificacion()

const formValido = ref(false)
const guardando = ref(false)
const datos = ref(empresaFormVacia())
const auxilioPrimera = ref(true)
const logo = ref<string | null>(null)
const selectorIcono = ref<HTMLInputElement | null>(null)
const procesandoIcono = ref(false)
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
    logo.value = e.logo
  }
})

async function elegirIcono(evento: Event) {
  const entrada = evento.target as HTMLInputElement
  const archivo = entrada.files?.[0]
  entrada.value = ''
  if (!archivo) return
  procesandoIcono.value = true
  try {
    logo.value = await prepararIcono(archivo)
  } catch (e) {
    notificar(mensajeError(e), 'error')
  } finally {
    procesandoIcono.value = false
  }
}

async function guardar() {
  if (!formValido.value) return
  guardando.value = true
  try {
    await empresaStore.guardar({ ...empresaDesdeForm(datos.value), auxilioPrimeraQuincena: auxilioPrimera.value, logo: logo.value })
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
        <div class="text-title-small mb-2">Ícono de la app</div>
        <div class="d-flex align-center ga-4 mb-4">
          <v-avatar size="72" rounded="lg" class="border">
            <v-img :src="urlIcono(logo)" :alt="logo ? 'Ícono de la empresa' : 'Ícono de MicroEmpresa'" />
          </v-avatar>
          <div class="d-flex flex-column ga-1">
            <div class="d-flex flex-wrap ga-2">
              <v-btn v-if="puedeEditar" variant="tonal" prepend-icon="mdi-image-plus-outline" :loading="procesandoIcono" @click="selectorIcono?.click()">
                {{ logo ? 'Cambiar' : 'Subir ícono' }}
              </v-btn>
              <v-btn v-if="puedeEditar && logo" variant="text" color="error" @click="logo = null">Quitar</v-btn>
            </div>
            <div class="text-body-small text-medium-emphasis">
              Se muestra en el menú, al ingresar y en la pestaña del navegador. Mejor una imagen cuadrada; se guarda en la base y se sincroniza.
            </div>
          </div>
          <input ref="selectorIcono" type="file" :accept="TIPOS_ICONO" hidden @change="elegirIcono" />
        </div>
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
