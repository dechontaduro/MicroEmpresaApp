<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { TIPOS_DOCUMENTO_EMPRESA, type TipoPersona } from '../schema'
import { useEmpresaStore } from '../store'

const empresaStore = useEmpresaStore()
const router = useRouter()
const { notificar } = useNotificacion()

const formValido = ref(false)
const guardando = ref(false)
const datos = reactive({
  nombre: '',
  tipoDocumento: 'NIT' as (typeof TIPOS_DOCUMENTO_EMPRESA)[number],
  documento: '',
  tipoPersona: 'natural' as TipoPersona,
  direccion: '',
  telefono: '',
  correo: '',
})

const requerido = (v: string) => !!v?.trim() || 'Campo obligatorio'
const correoValido = (v: string) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Correo no válido'

onMounted(async () => {
  await empresaStore.cargar()
  const e = empresaStore.empresa
  if (e) {
    Object.assign(datos, {
      nombre: e.nombre,
      tipoDocumento: e.tipoDocumento,
      documento: e.documento,
      tipoPersona: e.tipoPersona,
      direccion: e.direccion ?? '',
      telefono: e.telefono ?? '',
      correo: e.correo ?? '',
    })
  }
})

async function guardar() {
  if (!formValido.value) return
  guardando.value = true
  try {
    await empresaStore.guardar({
      ...datos,
      nombre: datos.nombre.trim(),
      documento: datos.documento.trim(),
      direccion: datos.direccion.trim() || null,
      telefono: datos.telefono.trim() || null,
      correo: datos.correo.trim() || null,
    })
    notificar('Datos de la empresa guardados')
    router.push('/parametros')
  } catch (e) {
    notificar(`No se pudo guardar: ${e instanceof Error ? e.message : e}`, 'error')
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-form v-model="formValido" @submit.prevent="guardar">
    <v-card>
      <v-card-text class="d-flex flex-column ga-2">
        <v-text-field v-model="datos.nombre" label="Nombre o razón social" :rules="[requerido]" />
        <v-row density="compact">
          <v-col cols="4" sm="3">
            <v-select v-model="datos.tipoDocumento" :items="TIPOS_DOCUMENTO_EMPRESA" label="Tipo" />
          </v-col>
          <v-col cols="8" sm="9">
            <v-text-field v-model="datos.documento" label="Número de documento" :rules="[requerido]" inputmode="numeric" />
          </v-col>
        </v-row>

        <div class="text-title-small mt-2">Tipo de empleador</div>
        <v-radio-group v-model="datos.tipoPersona" inline hide-details color="primary">
          <v-radio label="Persona natural" value="natural" />
          <v-radio label="Persona jurídica" value="juridica" />
        </v-radio-group>
        <div class="text-body-small text-medium-emphasis mb-2">
          Se usa para sugerir la exoneración de salud empleador, SENA e ICBF (art. 114-1 E.T.). La exoneración se confirma en los parámetros de cada año.
        </div>

        <v-text-field v-model="datos.direccion" label="Dirección" />
        <v-row density="compact">
          <v-col cols="12" sm="6">
            <v-text-field v-model="datos.telefono" label="Teléfono" inputmode="tel" />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field v-model="datos.correo" label="Correo" type="email" :rules="[correoValido]" />
          </v-col>
        </v-row>
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn to="/parametros">Cancelar</v-btn>
        <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!formValido">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-form>
</template>
