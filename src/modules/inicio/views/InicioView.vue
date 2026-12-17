<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { computed, onMounted, ref } from 'vue'
import { useBaseDatosStore } from '@/core/db/store'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { borrarSesionGuardada, useAuthStore } from '@/modules/auth/store'
import { formatearPesos } from '@/core/utils/dinero'
import { useEmpresaStore } from '@/modules/parametros/store'
import { listarParametros } from '@/modules/parametros/repository'
import type { ParametrosAnio } from '@/modules/parametros/schema'
import TotalesNomina from '@/modules/nomina/components/TotalesNomina.vue'
import ProvisionesAnio from '@/modules/nomina/components/ProvisionesAnio.vue'
import { anioUltimaNomina, provisionesDelAnio, type ProvisionesAnio as DatosProvisiones } from '@/modules/nomina/provisiones'
import { googleConfigurado } from '@/modules/sync/google'
import { useSyncStore } from '@/modules/sync/store'
import { nombreMes } from '@/modules/nomina/cierres'
import { empleadosDeNomina, lineasDeEmpleados, ultimaNominaCalculada } from '@/modules/nomina/repository'
import type { Nomina, NominaEmpleado, NominaLinea } from '@/modules/nomina/schema'

const baseDatos = useBaseDatosStore()
const empresaStore = useEmpresaStore()
const { notificar } = useNotificacion()

const auth = useAuthStore()
const sync = useSyncStore()
const verSync = googleConfigurado && auth.puede('sync')
const parametros = ref<ParametrosAnio[]>([])
const descargando = ref(false)
const dialogoCarga = ref(false)
const archivoCopia = ref<File | null>(null)
const cargandoCopia = ref(false)
const errorCopia = ref('')
const anioActual = new Date().getFullYear()
const parametroActual = computed(() => parametros.value.find((p) => p.anio === anioActual))

/** Totales de la última nómina calculada (solo para quien puede ver la nómina). */
const ultimaNomina = ref<{ nomina: Nomina; filas: NominaEmpleado[]; lineas: NominaLinea[] } | null>(null)
/** Provisiones acumuladas del año de la última nómina. */
const provisiones = ref<DatosProvisiones | null>(null)

const mesUltimaNomina = computed(() => {
  const n = ultimaNomina.value?.nomina
  if (!n) return ''
  const texto = nombreMes(n.anio, n.mes)
  return texto.charAt(0).toUpperCase() + texto.slice(1)
})

onMounted(async () => {
  await empresaStore.cargar()
  parametros.value = await listarParametros()
  if (auth.puede('nomina')) {
    const nomina = await ultimaNominaCalculada()
    if (nomina) {
      const filas = await empleadosDeNomina(nomina.id)
      ultimaNomina.value = { nomina, filas, lineas: await lineasDeEmpleados(filas.map((f) => f.id)) }
    }
    const anio = await anioUltimaNomina()
    if (anio) provisiones.value = await provisionesDelAnio(anio)
  }
})

async function cargarCopia() {
  if (!archivoCopia.value) return
  cargandoCopia.value = true
  errorCopia.value = ''
  try {
    await baseDatos.cargarCopia(archivoCopia.value)
    // La auditoría queda en la base recién cargada.
    await registrarAuditoria({ modulo: 'sync', accion: 'cargar_copia', detalle: { archivo: archivoCopia.value.name } })
    borrarSesionGuardada()
    location.replace(location.pathname + '#/login')
    location.reload()
  } catch (e) {
    errorCopia.value = mensajeError(e)
    cargandoCopia.value = false
  }
}

async function descargar() {
  descargando.value = true
  try {
    await baseDatos.descargarCopia()
  } catch (e) {
    notificar(`No se pudo descargar la copia: ${mensajeError(e)}`, 'error')
  } finally {
    descargando.value = false
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div>
      <!-- El nombre de la empresa ya se muestra en la barra superior. -->
      <div v-if="!empresaStore.empresa" class="text-headline-small font-weight-bold">Bienvenido</div>
      <div class="text-medium-emphasis">Gestión de empleados y nómina</div>
    </div>

    <v-alert
      v-if="empresaStore.cargada && !empresaStore.empresa"
      type="info"
      variant="tonal"
      title="Configura tu empresa"
      text="Registra los datos del empleador para empezar."
    >
      <template #append>
        <v-btn color="primary" variant="flat" to="/parametros/empresa">Configurar</v-btn>
      </template>
    </v-alert>

    <TotalesNomina
      v-if="ultimaNomina"
      :filas="ultimaNomina.filas"
      :lineas="ultimaNomina.lineas"
      :titulo="mesUltimaNomina"
      :subtitulo="`Nómina · ${ultimaNomina.filas.length} ${ultimaNomina.filas.length === 1 ? 'empleado' : 'empleados'}`"
    >
      <template #append>
        <v-chip size="small" variant="tonal" :color="ultimaNomina.nomina.estado === 'cerrada' ? 'success' : 'warning'">
          {{ ultimaNomina.nomina.estado === 'cerrada' ? 'Cerrada' : 'Borrador' }}
        </v-chip>
      </template>
      <template #acciones>
        <v-card-actions>
          <v-btn color="primary" :to="`/nomina/${ultimaNomina.nomina.id}`">Ver nómina</v-btn>
        </v-card-actions>
      </template>
    </TotalesNomina>

    <ProvisionesAnio v-if="provisiones" :datos="provisiones" />

    <v-alert
      v-if="!baseDatos.persistente"
      type="warning"
      variant="tonal"
      title="Los datos no se están guardando"
    >
      Este navegador no permite el almacenamiento local, así que la base solo vive en memoria y se pierde al cerrar.
      Usa Chrome, Edge o Safari actualizados y fuera del modo incógnito.
      <div v-if="baseDatos.motivoNoPersistente" class="text-body-small mt-1">Detalle: {{ baseDatos.motivoNoPersistente }}</div>
    </v-alert>

    <v-row density="compact">
      <v-col cols="12" md="6">
        <v-card height="100%">
          <v-card-item prepend-icon="mdi-calendar-month-outline" title="Parámetros del año" :subtitle="String(anioActual)" />
          <v-card-text v-if="parametroActual">
            <div class="d-flex justify-space-between py-1">
              <span class="text-medium-emphasis">Salario mínimo</span>
              <strong>{{ formatearPesos(parametroActual.smmlv) }}</strong>
            </div>
            <div class="d-flex justify-space-between py-1">
              <span class="text-medium-emphasis">Auxilio de transporte</span>
              <strong>{{ formatearPesos(parametroActual.auxilioTransporte) }}</strong>
            </div>
          </v-card-text>
          <v-card-text v-else class="text-medium-emphasis">
            No hay parámetros para {{ anioActual }}. Regístralos antes de liquidar nómina de este año.
          </v-card-text>
          <v-card-actions>
            <v-btn color="primary" :to="parametroActual ? `/parametros/anios/${anioActual}` : '/parametros/anios/nuevo'">
              {{ parametroActual ? 'Ver' : 'Registrar' }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>

      <v-col cols="12" md="6">
        <v-card height="100%">
          <v-card-item prepend-icon="mdi-database-outline" title="Base de datos" :subtitle="`SQLite ${baseDatos.versionSqlite}`" />
          <v-card-text>
            <div class="d-flex justify-space-between align-center py-1">
              <span class="text-medium-emphasis">Almacenamiento</span>
              <v-chip :color="baseDatos.persistente ? 'success' : 'warning'" size="small" variant="tonal">
                {{ baseDatos.persistente ? 'En este dispositivo' : 'Solo en memoria' }}
              </v-chip>
            </div>
            <div class="d-flex justify-space-between align-center py-1">
              <span class="text-medium-emphasis">Protegido contra borrado</span>
              <v-chip :color="baseDatos.almacenamientoProtegido ? 'success' : 'warning'" size="small" variant="tonal">
                {{ baseDatos.almacenamientoProtegido ? 'Sí' : 'No' }}
              </v-chip>
            </div>
            <div class="d-flex justify-space-between align-center py-1">
              <span class="text-medium-emphasis">Versión del esquema</span>
              <span class="text-body-small">{{ baseDatos.versionEsquema }}</span>
            </div>
            <div v-if="verSync" class="d-flex justify-space-between align-center py-1">
              <span class="text-medium-emphasis">Google Drive</span>
              <v-chip :color="!sync.estado ? 'default' : sync.debeRecordar ? 'warning' : 'success'" size="small" variant="tonal">
                {{ !sync.estado ? 'Sin sincronizar' : sync.dias === 0 ? 'Sincronizada hoy' : `Hace ${sync.dias} ${sync.dias === 1 ? 'día' : 'días'}` }}
              </v-chip>
            </div>
            <div v-if="!verSync" class="text-body-small text-medium-emphasis mt-2">Descarga una copia de vez en cuando.</div>
            <div v-else-if="sync.debeRecordar" class="text-body-small text-warning mt-2">
              {{ sync.estado ? 'Hace varios días que no sincronizas con Drive.' : 'Sube la base a Google Drive para tener una copia segura.' }}
            </div>
          </v-card-text>
          <v-card-actions>
            <v-btn v-if="verSync" color="primary" prepend-icon="mdi-google-drive" to="/sincronizacion">Drive</v-btn>
            <v-btn :color="verSync ? undefined : 'primary'" prepend-icon="mdi-download" :loading="descargando" @click="descargar">
              Descargar copia
            </v-btn>
            <v-btn v-if="auth.usuario?.esAdmin" prepend-icon="mdi-upload" @click="dialogoCarga = true">Cargar copia</v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="dialogoCarga" max-width="460" :persistent="cargandoCopia">
      <v-card title="Cargar una copia">
        <v-card-text class="d-flex flex-column ga-3">
          <v-alert type="warning" variant="tonal" density="compact">
            Todos los datos actuales de este dispositivo se reemplazarán por los de la copia. Descarga antes una copia si
            quieres conservarlos.
          </v-alert>
          <v-file-input
            v-model="archivoCopia"
            label="Archivo de copia (.sqlite3)"
            accept=".sqlite3,.sqlite,.db,application/vnd.sqlite3,application/x-sqlite3"
            prepend-icon=""
            prepend-inner-icon="mdi-paperclip"
            show-size
          />
          <v-alert v-if="errorCopia" type="error" variant="tonal" density="compact" :text="errorCopia" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="cargandoCopia" @click="dialogoCarga = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" :disabled="!archivoCopia" :loading="cargandoCopia" @click="cargarCopia">
            Reemplazar datos
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
