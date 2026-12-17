<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { borrarSesionGuardada, useAuthStore } from '@/modules/auth/store'
import { useEmpresaStore } from '@/modules/parametros/store'
import { cambiarNombreDispositivo, nombreDispositivo } from '../estado'
import { googleConfigurado, selectorDisponible } from '../google'
import { obtenerRespaldo, type RespaldoLocal } from '../respaldo'
import { DIAS_RECORDATORIO, useSyncStore } from '../store'

const sync = useSyncStore()
const auth = useAuthStore()
const empresa = useEmpresaStore()
const router = useRouter()
const { notificar } = useNotificacion()
const puedeEditar = auth.puede('sync', 'editar')

const respaldo = ref<RespaldoLocal | null>(null)
const dispositivo = ref(nombreDispositivo())
const confirmarUsar = ref(false)
const confirmarDesvincular = ref(false)
const nombreArchivo = ref('')

onMounted(async () => {
  await empresa.cargar()
  nombreArchivo.value = `MicroEmpresa - ${empresa.empresa?.nombre ?? 'base'}.sqlite3`
  respaldo.value = await obtenerRespaldo()
})

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const textoDias = computed(() => {
  const d = sync.dias
  if (d === null) return ''
  return d === 0 ? 'hoy' : d === 1 ? 'hace 1 día' : `hace ${d} días`
})

// Los errores se muestran desde el store; aquí solo se evita que queden sin manejar.
const intentar = async <T,>(accion: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await accion()
  } catch {
    return undefined
  }
}

async function sincronizar() {
  const r = await intentar(() => sync.sincronizar())
  if (r === 'al_dia') notificar('Todo al día: no hay cambios para sincronizar')
  else if (r === 'subir') notificar('Cambios subidos a Drive')
  else if (r === 'conflicto') notificar('Hay cambios en este dispositivo y en Drive: elige cuál conservar', 'warning')
}

async function crear() {
  await intentar(() => sync.crear(nombreArchivo.value.trim() || 'MicroEmpresa.sqlite3'))
  if (sync.estado) notificar('Base subida a tu Google Drive')
}

async function usarDeDrive() {
  confirmarUsar.value = false
  const usada = await intentar(() => sync.usarArchivoDeDrive())
  if (usada) {
    // Puede ser la base de otra empresa o de otra persona: se ingresa con los usuarios de esa base.
    borrarSesionGuardada()
    location.replace(location.pathname + '#/login')
    location.reload()
  }
}

function desvincular() {
  sync.desvincular()
  confirmarDesvincular.value = false
  notificar('Esta base ya no se sincroniza con Drive')
}

function guardarDispositivo() {
  cambiarNombreDispositivo(dispositivo.value)
  dispositivo.value = nombreDispositivo()
  notificar('Nombre del dispositivo guardado')
}

function descargarRespaldo() {
  const r = respaldo.value
  if (!r) return
  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.sqlite3' }))
  enlace.download = `microempresa-respaldo-${r.fecha.slice(0, 10)}.sqlite3`
  enlace.click()
  URL.revokeObjectURL(enlace.href)
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <v-alert v-if="!googleConfigurado" type="info" variant="tonal" title="Sincronización no configurada">
      Esta instalación de la app no tiene configurada la conexión con Google Drive. Mientras tanto puedes usar
      <strong>Descargar copia</strong> en el inicio. La configuración se explica en docs/GOOGLE-DRIVE.md.
      <template #append><v-btn variant="text" @click="router.push('/')">Ir al inicio</v-btn></template>
    </v-alert>

    <template v-else>
      <v-alert v-if="sync.error" type="error" variant="tonal" closable :text="sync.error" @click:close="sync.error = ''" />

      <!-- Vinculada a un archivo -->
      <v-card v-if="sync.estado">
        <v-card-item prepend-icon="mdi-google-drive" title="Archivo en Drive">
          <template #subtitle><span class="text-wrap">{{ sync.estado.nombre }}</span></template>
        </v-card-item>
        <v-card-text class="pt-0 d-flex flex-column ga-1">
          <div class="d-flex justify-space-between ga-2">
            <span class="text-medium-emphasis">Última sincronización</span>
            <span class="text-right" :class="{ 'text-warning': sync.debeRecordar }">{{ textoDias }} · {{ fechaHora(sync.estado.ultimaSync) }}</span>
          </div>
          <div v-if="sync.estado.cuenta" class="d-flex justify-space-between ga-2">
            <span class="text-medium-emphasis">Cuenta de Google</span>
            <span class="text-right text-truncate">{{ sync.estado.cuenta }}</span>
          </div>
          <div v-if="sync.archivo" class="d-flex justify-space-between ga-2">
            <span class="text-medium-emphasis">Última modificación en Drive</span>
            <span class="text-right">
              {{ fechaHora(sync.archivo.modifiedTime) }}{{ sync.archivo.lastModifyingUser?.displayName ? ` · ${sync.archivo.lastModifyingUser.displayName}` : '' }}{{ sync.archivo.appProperties?.dispositivo ? ` (${sync.archivo.appProperties.dispositivo})` : '' }}
            </span>
          </div>
          <div v-if="sync.debeRecordar" class="text-body-small text-warning mt-1">
            Llevas {{ DIAS_RECORDATORIO === 1 ? 'un día' : `${DIAS_RECORDATORIO} días` }} o más sin sincronizar: si se pierde este dispositivo, se pierden los cambios.
          </div>
        </v-card-text>
        <v-card-actions class="px-4 pb-4 flex-wrap ga-2">
          <v-btn color="primary" variant="flat" prepend-icon="mdi-sync" :loading="sync.ocupado" @click="sincronizar">Sincronizar</v-btn>
          <v-btn v-if="sync.archivo?.webViewLink" variant="text" prepend-icon="mdi-open-in-new" :href="sync.archivo.webViewLink" target="_blank" rel="noopener">Abrir en Drive</v-btn>
          <v-spacer />
          <v-btn v-if="puedeEditar" variant="text" color="error" :disabled="sync.ocupado" @click="confirmarDesvincular = true">Dejar de sincronizar</v-btn>
        </v-card-actions>
      </v-card>

      <!-- Conflicto -->
      <v-card v-if="sync.conflicto" color="warning" variant="tonal">
        <v-card-item prepend-icon="mdi-alert-outline" title="Hay cambios en los dos lados" />
        <v-card-text class="pt-0">
          Desde la última sincronización cambió la base de este dispositivo y también la de Drive{{ sync.archivo?.lastModifyingUser?.displayName ? ` (la subió ${sync.archivo.lastModifyingUser.displayName})` : '' }}.
          No se pueden unir: elige cuál conservar. La otra no se pierde del todo: si eliges la de Drive, la de este dispositivo queda guardada como respaldo
          aquí abajo; si eliges la de este dispositivo, Drive guarda la versión anterior en su historial de versiones.
        </v-card-text>
        <v-card-actions class="px-4 pb-4 flex-wrap ga-2">
          <v-btn v-if="puedeEditar" variant="flat" color="warning" :loading="sync.ocupado" @click="intentar(sync.conservarLocal)">Conservar la de este dispositivo</v-btn>
          <v-btn variant="outlined" :loading="sync.ocupado" @click="intentar(sync.conservarDrive)">Conservar la de Drive</v-btn>
        </v-card-actions>
      </v-card>

      <!-- Sin vincular -->
      <v-card v-if="!sync.estado">
        <v-card-item prepend-icon="mdi-google-drive" title="Guardar en Drive" />
        <v-card-text class="pt-0 d-flex flex-column ga-3">
          <div class="text-body-medium">
            La base de este dispositivo se guarda como un archivo en Google Drive. Así tienes una copia segura y puedes usar la
            misma base en otros celulares o computadores, o compartirla con otras personas desde Drive.
          </div>
          <template v-if="puedeEditar">
            <div class="text-title-small">Subir esta base a mi Drive</div>
            <v-text-field v-model="nombreArchivo" label="Nombre del archivo" density="compact" hide-details />
            <div>
              <v-btn color="primary" variant="flat" prepend-icon="mdi-cloud-upload-outline" :loading="sync.ocupado" @click="crear">Subir a Drive</v-btn>
            </div>
          </template>
          <template v-if="selectorDisponible">
            <v-divider />
            <div class="text-title-small">Usar una base que ya está en Drive</div>
            <div class="text-body-small text-medium-emphasis">
              Por ejemplo, la que subiste desde otro dispositivo o la que otra persona te compartió. Reemplaza la base de este dispositivo.
            </div>
            <div>
              <v-btn variant="outlined" prepend-icon="mdi-folder-google-drive" :disabled="sync.ocupado" @click="confirmarUsar = true">Elegir en Drive</v-btn>
            </div>
          </template>
        </v-card-text>
      </v-card>

      <v-card>
        <v-card-item prepend-icon="mdi-account-circle-outline" title="Cuenta y dispositivo" />
        <v-card-text class="pt-0 d-flex flex-column ga-3">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <span>{{ sync.conectado ? 'Conectado a Google en esta sesión' : 'Sin conexión con Google' }}</span>
            <v-btn v-if="sync.conectado" variant="text" size="small" @click="sync.desconectar">Desconectar</v-btn>
            <v-btn v-else variant="text" size="small" :loading="sync.ocupado" @click="intentar(sync.conectar)">Conectar</v-btn>
          </div>
          <div class="d-flex align-center ga-2">
            <v-text-field v-model="dispositivo" label="Nombre de este dispositivo" density="compact" hide-details hint="Se muestra en Drive para saber desde dónde se subió cada copia" />
            <v-btn variant="text" @click="guardarDispositivo">Guardar</v-btn>
          </div>
          <div class="text-body-small text-medium-emphasis">
            Para que otra persona use esta base: en Google Drive, comparte el archivo con su correo como <strong>editor</strong>. Ella, en su app, elige
            <strong>Elegir en Drive</strong> (en esta pantalla o al cargar una base existente) e ingresa con su usuario de la app.
          </div>
        </v-card-text>
      </v-card>

      <v-card v-if="respaldo">
        <v-card-item prepend-icon="mdi-backup-restore" title="Respaldo local" :subtitle="`${respaldo.motivo} · ${fechaHora(respaldo.fecha)}`" />
        <v-card-text class="pt-0 text-body-small text-medium-emphasis">
          Copia de la base de este dispositivo guardada antes del último reemplazo. Si hace falta, descárgala y cárgala con <strong>Cargar copia</strong> en el inicio.
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-btn variant="text" prepend-icon="mdi-download" @click="descargarRespaldo">Descargar respaldo</v-btn>
        </v-card-actions>
      </v-card>
    </template>

    <v-dialog v-model="confirmarUsar" max-width="440">
      <v-card title="¿Usar una base de Drive?">
        <v-card-text>
          La base de este dispositivo se reemplaza por la que elijas (queda guardada como respaldo local). Después ingresas con un usuario de esa base.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmarUsar = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" @click="usarDeDrive">Elegir archivo</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="confirmarDesvincular" max-width="420">
      <v-card title="¿Dejar de sincronizar?">
        <v-card-text>Esta base deja de sincronizarse con el archivo de Drive. No se borra nada: ni el archivo en Drive ni los datos de este dispositivo.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmarDesvincular = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" @click="desvincular">Dejar de sincronizar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
