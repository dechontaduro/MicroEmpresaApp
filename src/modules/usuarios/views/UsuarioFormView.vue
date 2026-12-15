<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { estaBloqueado } from '@/modules/auth/bloqueo'
import { useAuthStore } from '@/modules/auth/store'
import { generarClaveTemporal } from '../clave-temporal'
import { listarRoles, obtenerUsuario, type UsuarioConRol } from '../repository'
import type { Rol } from '../schema'
import { crearUsuario, desbloquearUsuario, editarUsuario, restablecerClave } from '../servicio'
import { validarClave, validarNombrePersona, validarNombreUsuario } from '../validaciones'

const props = defineProps<{ id?: number }>()

const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()

const esNuevo = computed(() => props.id === undefined)
const esPropio = computed(() => props.id === auth.usuario?.id)
const valido = ref(false)
const guardando = ref(false)
const error = ref('')
const roles = ref<Rol[]>([])
const original = ref<UsuarioConRol | null>(null)
const noEncontrado = ref(false)
const datos = ref({ nombre: '', usuario: '', rolId: 1, activo: true, claveTemporal: generarClaveTemporal() })

const dialogoClave = ref(false)
const nuevaClaveTemporal = ref('')
const claveCreada = ref<{ usuario: string; clave: string } | null>(null)

const reglaNombre = (v: string) => validarNombrePersona(v) ?? true
const reglaUsuario = (v: string) => validarNombreUsuario(v) ?? true
const reglaClave = (v: string) => validarClave(v) ?? true
const bloqueado = computed(() => estaBloqueado(original.value?.bloqueadoHasta ?? null))

onMounted(async () => {
  roles.value = await listarRoles()
  if (esNuevo.value) return
  const u = await obtenerUsuario(props.id!)
  if (!u) {
    noEncontrado.value = true
    return
  }
  original.value = u
  datos.value = { nombre: u.nombre, usuario: u.usuario, rolId: u.rolId, activo: u.activo, claveTemporal: '' }
})

async function guardar() {
  if (!valido.value) return
  guardando.value = true
  error.value = ''
  try {
    const { claveTemporal, ...resto } = datos.value
    if (esNuevo.value) {
      await crearUsuario({ ...resto, claveTemporal })
      claveCreada.value = { usuario: resto.usuario.trim().toLowerCase(), clave: claveTemporal }
      return
    }
    await editarUsuario(props.id!, resto, auth.usuario!.id)
    if (esPropio.value) await auth.refrescar()
    notificar('Usuario actualizado')
    router.push('/usuarios')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}

function abrirRestablecer() {
  nuevaClaveTemporal.value = generarClaveTemporal()
  dialogoClave.value = true
}

async function confirmarRestablecer() {
  await restablecerClave(props.id!, nuevaClaveTemporal.value)
  dialogoClave.value = false
  claveCreada.value = { usuario: original.value!.usuario, clave: nuevaClaveTemporal.value }
}

async function desbloquear() {
  await desbloquearUsuario(props.id!)
  original.value = await obtenerUsuario(props.id!)
  notificar('Usuario desbloqueado')
}

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    notificar('Copiado')
  } catch {
    notificar('No se pudo copiar', 'warning')
  }
}
</script>

<template>
  <v-alert v-if="noEncontrado" type="warning" variant="tonal" text="El usuario no existe.">
    <template #append><v-btn to="/usuarios">Volver</v-btn></template>
  </v-alert>

  <v-card v-else-if="claveCreada" max-width="520" class="mx-auto">
    <v-card-item prepend-icon="mdi-key-variant" title="Contraseña temporal" />
    <v-card-text>
      <p class="mb-4">
        Entrégale estos datos a la persona. Al ingresar por primera vez deberá crear su propia contraseña.
        <strong>Esta contraseña no se volverá a mostrar.</strong>
      </p>
      <v-list density="comfortable" class="bg-surface-light rounded-lg">
        <v-list-item title="Usuario" :subtitle="claveCreada.usuario" />
        <v-list-item title="Contraseña temporal">
          <v-list-item-subtitle class="text-title-medium font-weight-bold">{{ claveCreada.clave }}</v-list-item-subtitle>
          <template #append>
            <v-btn icon="mdi-content-copy" variant="text" title="Copiar" @click="copiar(claveCreada.clave)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card-text>
    <v-card-actions class="pa-4">
      <v-spacer />
      <v-btn color="primary" variant="flat" to="/usuarios">Listo</v-btn>
    </v-card-actions>
  </v-card>

  <div v-else class="d-flex flex-column ga-4">
    <v-form v-model="valido" @submit.prevent="guardar">
      <v-card>
        <v-card-text class="d-flex flex-column ga-2">
          <v-text-field v-model="datos.nombre" label="Nombre completo" :rules="[reglaNombre]" />
          <v-text-field v-model="datos.usuario" label="Usuario" :rules="[reglaUsuario]" autocapitalize="none" />
          <v-select v-model="datos.rolId" :items="roles" item-title="nombre" item-value="id" label="Rol" />
          <v-text-field
            v-if="esNuevo"
            v-model="datos.claveTemporal"
            label="Contraseña temporal"
            :rules="[reglaClave]"
            hint="La persona deberá cambiarla al ingresar"
            persistent-hint
          >
            <template #append-inner>
              <v-btn icon="mdi-refresh" variant="text" size="small" title="Generar otra" @click="datos.claveTemporal = generarClaveTemporal()" />
            </template>
          </v-text-field>
          <v-switch
            v-model="datos.activo"
            color="primary"
            inset
            label="Activo"
            :disabled="esPropio"
            :hint="esPropio ? 'No puedes desactivar tu propio usuario' : 'Un usuario inactivo no puede ingresar'"
            persistent-hint
          />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" class="mt-2" />
        </v-card-text>
        <v-card-actions class="pa-4">
          <v-spacer />
          <v-btn to="/usuarios">Cancelar</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="guardando" :disabled="!valido">
            {{ esNuevo ? 'Crear usuario' : 'Guardar' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-form>

    <v-card v-if="original">
      <v-card-item prepend-icon="mdi-shield-lock-outline" title="Seguridad" />
      <v-card-text class="d-flex flex-column ga-2">
        <div class="d-flex justify-space-between">
          <span class="text-medium-emphasis">Último ingreso</span>
          <span>{{ original.ultimoIngreso ? new Date(original.ultimoIngreso).toLocaleString('es-CO') : 'Nunca' }}</span>
        </div>
        <v-alert v-if="bloqueado" type="error" variant="tonal" density="compact" text="Bloqueado por intentos fallidos.">
          <template #append><v-btn variant="text" @click="desbloquear">Desbloquear</v-btn></template>
        </v-alert>
      </v-card-text>
      <v-card-actions v-if="!esPropio" class="px-4 pb-4">
        <v-btn variant="tonal" prepend-icon="mdi-lock-reset" @click="abrirRestablecer">Restablecer contraseña</v-btn>
      </v-card-actions>
      <v-card-actions v-else class="px-4 pb-4">
        <v-btn variant="tonal" prepend-icon="mdi-lock-reset" to="/cambiar-clave">Cambiar mi contraseña</v-btn>
      </v-card-actions>
    </v-card>

    <v-dialog v-model="dialogoClave" max-width="420">
      <v-card title="¿Restablecer la contraseña?">
        <v-card-text>
          Se asignará una contraseña temporal a <strong>@{{ original?.usuario }}</strong> y deberá cambiarla al ingresar.
          Su contraseña actual dejará de funcionar.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialogoClave = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" @click="confirmarRestablecer">Restablecer</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
