<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { validarClave } from '@/modules/usuarios/validaciones'
import { cambiarClave } from '../servicio'
import { useAuthStore } from '../store'

const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()

const obligatorio = auth.usuario?.debeCambiarClave ?? false
const valido = ref(false)
const actual = ref('')
const nueva = ref('')
const confirmacion = ref('')
const ver = ref(false)
const guardando = ref(false)
const error = ref('')

const reglaClave = (v: string) => validarClave(v) ?? true
const reglaConfirmacion = (v: string) => v === nueva.value || 'Las contraseñas no coinciden'

async function guardar() {
  if (!valido.value || !auth.usuario) return
  guardando.value = true
  error.value = ''
  try {
    await cambiarClave(auth.usuario.id, actual.value, nueva.value)
    await auth.refrescar()
    notificar('Contraseña actualizada')
    router.replace('/')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-card max-width="520" class="mx-auto">
    <v-card-text>
      <v-alert v-if="obligatorio" type="info" variant="tonal" class="mb-4">
        Tienes una contraseña temporal. Crea una nueva para continuar.
      </v-alert>
      <v-form v-model="valido" class="d-flex flex-column ga-2" @submit.prevent="guardar">
        <v-text-field
          v-model="actual"
          :label="obligatorio ? 'Contraseña temporal' : 'Contraseña actual'"
          :type="ver ? 'text' : 'password'"
          :rules="[(v: string) => !!v || 'Campo obligatorio']"
          autocomplete="current-password"
        />
        <v-text-field
          v-model="nueva"
          label="Nueva contraseña"
          :type="ver ? 'text' : 'password'"
          :append-inner-icon="ver ? 'mdi-eye-off' : 'mdi-eye'"
          :rules="[reglaClave]"
          hint="Mínimo 8 caracteres, con letras y números"
          autocomplete="new-password"
          @click:append-inner="ver = !ver"
        />
        <v-text-field
          v-model="confirmacion"
          label="Confirmar nueva contraseña"
          :type="ver ? 'text' : 'password'"
          :rules="[reglaConfirmacion]"
          autocomplete="new-password"
        />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <div class="d-flex ga-2 mt-2">
          <v-spacer />
          <v-btn v-if="!obligatorio" @click="router.back()">Cancelar</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!valido">Guardar</v-btn>
        </div>
      </v-form>
    </v-card-text>
  </v-card>
</template>
