<script setup lang="ts">
/** Raíz del sitio (./ en el build): los archivos de public/ se piden desde ahí. */
const baseUrl = import.meta.env.BASE_URL
import { mensajeError } from '@/core/utils/errores'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEmpresaStore } from '@/modules/parametros/store'
import { useAuthStore } from '../store'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const empresaStore = useEmpresaStore()
empresaStore.cargar()

const usuario = ref('')
const clave = ref('')
const recordar = ref(true)
const verClave = ref(false)
const ingresando = ref(false)
const error = ref('')
const puedeEnviar = computed(() => usuario.value.trim() && clave.value)

function horaLocal(iso: string) {
  return new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
}

async function ingresar() {
  if (!puedeEnviar.value) return
  ingresando.value = true
  error.value = ''
  try {
    const r = await auth.ingresar(usuario.value, clave.value, recordar.value)
    if (r.ok) {
      const volver = typeof route.query.volver === 'string' ? route.query.volver : '/'
      router.replace(r.usuario.debeCambiarClave ? '/cambiar-clave' : volver)
      return
    }
    clave.value = ''
    if (r.motivo === 'bloqueado') error.value = `Demasiados intentos fallidos. Intenta de nuevo después de las ${horaLocal(r.hasta)}.`
    else if (r.motivo === 'inactivo') error.value = 'Este usuario está desactivado. Habla con el administrador.'
    else error.value = 'Usuario o contraseña incorrectos.'
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    ingresando.value = false
  }
}
</script>

<template>
  <div class="fondo d-flex align-center justify-center pa-4">
    <v-card class="tarjeta pa-2" elevation="6">
      <v-card-text class="text-center">
        <v-img :src="`${baseUrl}logo.svg`" width="64" height="64" class="mx-auto mb-3" />
        <div class="text-headline-small font-weight-bold">{{ empresaStore.empresa?.nombre ?? 'MicroEmpresa' }}</div>
        <div class="text-medium-emphasis">Ingresa para continuar</div>
      </v-card-text>
      <v-card-text>
        <v-form class="d-flex flex-column ga-2" @submit.prevent="ingresar">
          <v-text-field
            v-model="usuario"
            label="Usuario"
            prepend-inner-icon="mdi-account-outline"
            autocapitalize="none"
            autocomplete="username"
            autofocus
          />
          <v-text-field
            v-model="clave"
            label="Contraseña"
            prepend-inner-icon="mdi-lock-outline"
            :type="verClave ? 'text' : 'password'"
            :append-inner-icon="verClave ? 'mdi-eye-off' : 'mdi-eye'"
            autocomplete="current-password"
            @click:append-inner="verClave = !verClave"
          />
          <v-checkbox v-model="recordar" label="Recordarme en este dispositivo" color="primary" density="compact" hide-details />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
          <v-btn type="submit" color="primary" size="large" block :loading="ingresando" :disabled="!puedeEnviar">Ingresar</v-btn>
          <div class="text-body-small text-medium-emphasis text-center mt-2">
            ¿Olvidaste la contraseña? Pide al administrador que la restablezca.
          </div>
        </v-form>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.fondo {
  min-height: 100dvh;
  background: linear-gradient(160deg, rgb(var(--v-theme-primary)) 0%, rgb(var(--v-theme-background)) 55%);
}
.tarjeta {
  width: 100%;
  max-width: 420px;
}
</style>
