<script setup lang="ts">
/** Raíz del sitio (./ en el build): los archivos de public/ se piden desde ahí. */
const baseUrl = import.meta.env.BASE_URL
import { mensajeError } from '@/core/utils/errores'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useBaseDatosStore } from '@/core/db/store'
import { useNotificacion } from '@/core/composables/useNotificacion'
import CamposEmpresa, { empresaDesdeForm, empresaFormVacia } from '@/modules/parametros/components/CamposEmpresa.vue'
import { validarClave, validarNombrePersona, validarNombreUsuario } from '@/modules/usuarios/validaciones'
import { crearBaseNueva } from '../servicio'
import { borrarSesionGuardada, useAuthStore } from '../store'
import { selectorDisponible } from '@/modules/sync/google'
import { useSyncStore } from '@/modules/sync/store'

const router = useRouter()
const baseDatos = useBaseDatosStore()
const auth = useAuthStore()
const { notificar } = useNotificacion()

const modo = ref<'inicio' | 'nueva' | 'copia'>('inicio')
const paso = ref(1)
const empresaValida = ref(false)
const adminValido = ref(false)
const empresa = ref(empresaFormVacia())
const admin = ref({ nombre: '', usuario: 'admin', clave: '', confirmacion: '' })
const verClave = ref(false)
const trabajando = ref(false)
const error = ref('')
const archivo = ref<File | null>(null)
const sync = useSyncStore()

const reglaNombre = (v: string) => validarNombrePersona(v) ?? true
const reglaUsuario = (v: string) => validarNombreUsuario(v) ?? true
const reglaClave = (v: string) => validarClave(v) ?? true
const reglaConfirmacion = (v: string) => v === admin.value.clave || 'Las contraseñas no coinciden'

async function crear() {
  if (!adminValido.value) return
  trabajando.value = true
  error.value = ''
  try {
    await crearBaseNueva({
      empresa: empresaDesdeForm(empresa.value),
      admin: { nombre: admin.value.nombre, usuario: admin.value.usuario, clave: admin.value.clave },
    })
    const r = await auth.ingresar(admin.value.usuario, admin.value.clave, true)
    if (!r.ok) throw new Error('La base se creó, pero no se pudo iniciar sesión.')
    notificar('¡Listo! Tu base de datos fue creada.')
    router.replace('/')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    trabajando.value = false
  }
}

/** Elige la base en Google Drive (propia o compartida) y la usa en este dispositivo, ya vinculada. */
async function cargarDeDrive() {
  error.value = ''
  try {
    if (await sync.usarArchivoDeDrive()) {
      borrarSesionGuardada()
      location.replace(location.pathname + '#/login')
      location.reload()
    }
  } catch {
    error.value = sync.error
  }
}

async function cargarCopia() {
  if (!archivo.value) return
  trabajando.value = true
  error.value = ''
  try {
    await baseDatos.cargarCopia(archivo.value)
    borrarSesionGuardada()
    // Se recarga la app para que todo lea la base nueva.
    location.replace(location.pathname + '#/login')
    location.reload()
  } catch (e) {
    error.value = mensajeError(e)
    trabajando.value = false
  }
}
</script>

<template>
  <div class="fondo d-flex align-center justify-center pa-4">
    <div class="contenedor">
      <div class="text-center mb-6">
        <v-img :src="`${baseUrl}logo.svg`" width="72" height="72" class="mx-auto mb-3" />
        <div class="text-headline-medium font-weight-bold">MicroEmpresa</div>
        <div class="text-medium-emphasis">Empleados y nómina de tu empresa</div>
      </div>

      <template v-if="modo === 'inicio'">
        <v-card class="mb-3" link @click="modo = 'nueva'">
          <v-card-item prepend-icon="mdi-database-plus-outline" append-icon="mdi-chevron-right">
            <v-card-title class="text-wrap">Crear base nueva</v-card-title>
            <v-card-subtitle class="text-wrap">Registra tu empresa y el usuario administrador</v-card-subtitle>
          </v-card-item>
        </v-card>
        <v-card link @click="modo = 'copia'">
          <v-card-item prepend-icon="mdi-database-import-outline" append-icon="mdi-chevron-right">
            <v-card-title class="text-wrap">Cargar una base existente</v-card-title>
            <v-card-subtitle class="text-wrap">{{ selectorDisponible ? 'Desde Google Drive o una copia (.sqlite3)' : 'Desde una copia (.sqlite3) que te compartieron' }}</v-card-subtitle>
          </v-card-item>
        </v-card>
      </template>

      <v-card v-else-if="modo === 'nueva'">
        <v-card-item>
          <template #prepend>
            <v-btn icon="mdi-arrow-left" variant="text" @click="paso === 1 ? (modo = 'inicio') : (paso = 1)" />
          </template>
          <v-card-title>{{ paso === 1 ? 'Datos de la empresa' : 'Usuario administrador' }}</v-card-title>
          <v-card-subtitle>Paso {{ paso }} de 2</v-card-subtitle>
        </v-card-item>

        <v-card-text v-show="paso === 1">
          <v-form v-model="empresaValida" @submit.prevent="empresaValida && (paso = 2)">
            <CamposEmpresa v-model="empresa" compacto />
            <v-btn type="submit" block color="primary" size="large" class="mt-4" :disabled="!empresaValida">Siguiente</v-btn>
          </v-form>
        </v-card-text>

        <v-card-text v-show="paso === 2">
          <v-form v-model="adminValido" class="d-flex flex-column ga-2" @submit.prevent="crear">
            <v-text-field v-model="admin.nombre" label="Tu nombre" :rules="[reglaNombre]" autocomplete="name" />
            <v-text-field v-model="admin.usuario" label="Usuario" :rules="[reglaUsuario]" autocapitalize="none" autocomplete="username" />
            <v-text-field
              v-model="admin.clave"
              label="Contraseña"
              :type="verClave ? 'text' : 'password'"
              :append-inner-icon="verClave ? 'mdi-eye-off' : 'mdi-eye'"
              :rules="[reglaClave]"
              autocomplete="new-password"
              hint="Mínimo 8 caracteres, con letras y números"
              @click:append-inner="verClave = !verClave"
            />
            <v-text-field
              v-model="admin.confirmacion"
              label="Confirmar contraseña"
              :type="verClave ? 'text' : 'password'"
              :rules="[reglaConfirmacion]"
              autocomplete="new-password"
            />
            <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
            <v-alert type="info" variant="tonal" density="compact">
              Guarda bien esta contraseña: la app funciona sin internet y no hay forma de recuperarla por correo.
            </v-alert>
            <v-btn type="submit" block color="primary" size="large" :loading="trabajando" :disabled="!adminValido">Crear base</v-btn>
          </v-form>
        </v-card-text>
      </v-card>

      <v-card v-else>
        <v-card-item>
          <template #prepend>
            <v-btn icon="mdi-arrow-left" variant="text" @click="modo = 'inicio'" />
          </template>
          <v-card-title class="text-wrap">Cargar una base existente</v-card-title>
        </v-card-item>
        <v-card-text class="d-flex flex-column ga-3">
          <p class="text-medium-emphasis">
            Elige la base en Google Drive o un archivo de copia (.sqlite3). Después ingresa con tu usuario y contraseña de esa base.
          </p>
          <template v-if="selectorDisponible">
            <v-btn block variant="outlined" size="large" prepend-icon="mdi-google-drive" :loading="sync.ocupado" @click="cargarDeDrive">Elegir en Google Drive</v-btn>
            <div class="text-body-small text-medium-emphasis text-center">o desde un archivo</div>
          </template>
          <v-file-input
            v-model="archivo"
            label="Archivo de copia"
            accept=".sqlite3,.sqlite,.db,application/vnd.sqlite3,application/x-sqlite3"
            prepend-icon=""
            prepend-inner-icon="mdi-paperclip"
            show-size
          />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
          <v-btn block color="primary" size="large" :disabled="!archivo" :loading="trabajando" @click="cargarCopia">Cargar</v-btn>
        </v-card-text>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.fondo {
  min-height: 100dvh;
  background: linear-gradient(160deg, rgb(var(--v-theme-primary)) 0%, rgb(var(--v-theme-background)) 55%);
}
.contenedor {
  width: 100%;
  max-width: 460px;
}
</style>
