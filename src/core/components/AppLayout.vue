<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay, useTheme } from 'vuetify'
import { menuPrincipal } from '@/core/router/menu'
import { TEMA_GUARDADO } from '@/core/plugins/vuetify'
import { useAuthStore } from '@/modules/auth/store'
import { urlIcono } from '@/modules/parametros/icono'
import { useEmpresaStore } from '@/modules/parametros/store'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { googleConfigurado } from '@/modules/sync/google'
import { useSyncStore } from '@/modules/sync/store'

const route = useRoute()
const router = useRouter()
const { mobile } = useDisplay()
const tema = useTheme()
const auth = useAuthStore()
const menuAbierto = ref(true)

const opcionesMenu = computed(() => menuPrincipal.filter((o) => !o.modulo || auth.puede(o.modulo)))
// En el celular caben pocas opciones: las demás van en "Más".
const opcionesBarra = computed(() => {
  const todas = opcionesMenu.value
  return todas.length <= 5 ? todas : todas.filter((o) => o.barraInferior)
})
const opcionesMas = computed(() => opcionesMenu.value.filter((o) => !opcionesBarra.value.includes(o)))
const enMas = computed(() => opcionesMas.value.some((o) => o.ruta === rutaMenuActiva.value))

const empresa = useEmpresaStore()
onMounted(() => {
  if (!empresa.cargada) empresa.cargar()
})
/** Nombre que se muestra como el de la app: el de la empresa, una vez configurada. */
const nombreApp = computed(() => empresa.empresa?.nombre?.trim() || 'MicroEmpresa')
watchEffect(() => {
  document.title = nombreApp.value
})

// En el inicio la barra muestra el nombre de la empresa; en las demás, el de la pantalla.
const titulo = computed(() => (route.path === '/' ? nombreApp.value : (route.meta.titulo ?? nombreApp.value)))

/** Las pantallas que no son una opción del menú (detalles, formularios) muestran "volver". */
const esPantallaDeMenu = computed(() => menuPrincipal.some((o) => o.ruta === route.path))

/** Pantalla padre: la ruta sin su último tramo que exista (p. ej. /nomina/3/empleado/4 → /nomina/3). */
function rutaPadre(): string {
  const tramos = route.path.split('/').filter(Boolean)
  while (tramos.length) {
    tramos.pop()
    const ruta = `/${tramos.join('/')}`
    if (router.resolve(ruta).matched.length) return ruta
  }
  return '/'
}

function volver() {
  // Si se llegó desde otra pantalla de la app, se vuelve a ella (conserva filtros y quincena); si no, al padre.
  if (window.history.state?.back) router.back()
  else router.replace(rutaPadre())
}
const esOscuro = computed(() => tema.global.current.value.dark)

// Sincronizar con Drive desde cualquier pantalla, si esta base está vinculada a un archivo.
const sync = useSyncStore()
const { notificar } = useNotificacion()
const verSync = computed(() => googleConfigurado && auth.puede('sync') && !!sync.estado)
const tituloSync = computed(() => {
  const d = sync.dias
  const ultima = d === null ? '' : d === 0 ? ' (última: hoy)' : ` (última: hace ${d} ${d === 1 ? 'día' : 'días'})`
  return `Sincronizar con Google Drive${ultima}`
})

async function sincronizar() {
  try {
    const r = await sync.sincronizar()
    if (r === 'al_dia') notificar('Todo al día: no hay cambios para sincronizar')
    else if (r === 'subir') notificar('Cambios subidos a Drive')
    else if (r === 'conflicto') {
      notificar('Hay cambios en este dispositivo y en Drive: elige cuál conservar', 'warning')
      router.push('/sincronizacion')
    }
    // Si se bajaron cambios de Drive, la app se recarga sola.
  } catch {
    notificar(sync.error || 'No se pudo sincronizar', 'error')
  }
}

/** Ruta del menú activa: la opción cuyo prefijo coincide con la ruta actual. */
const rutaMenuActiva = computed(() => {
  const coincidencias = opcionesMenu.value.filter((o) =>
    o.ruta === '/' ? route.path === '/' : route.path.startsWith(o.ruta),
  )
  return coincidencias.at(-1)?.ruta ?? '/'
})

async function salir() {
  await auth.salir()
  router.replace('/login')
}

function cambiarTema() {
  const nuevo = esOscuro.value ? 'claro' : 'oscuro'
  tema.change(nuevo)
  localStorage.setItem(TEMA_GUARDADO, nuevo)
}
</script>

<template>
  <v-navigation-drawer v-if="!mobile" v-model="menuAbierto" :rail="false" width="240">
    <div class="d-flex align-center ga-3 pa-4">
      <v-img :src="urlIcono(empresa.empresa?.logo)" width="36" height="36" max-width="36" class="flex-grow-0" />
      <span class="text-title-large font-weight-bold text-truncate" :title="nombreApp">{{ nombreApp }}</span>
    </div>
    <v-divider />
    <v-list nav density="comfortable" color="primary">
      <v-list-item
        v-for="opcion in opcionesMenu"
        :key="opcion.ruta"
        :to="opcion.ruta"
        :prepend-icon="opcion.icono"
        :title="opcion.titulo"
        :active="rutaMenuActiva === opcion.ruta"
        rounded="lg"
      />
    </v-list>
  </v-navigation-drawer>

  <v-app-bar color="primary" flat density="comfortable">
    <template #prepend>
      <v-app-bar-nav-icon v-if="!mobile" @click="menuAbierto = !menuAbierto" />
      <v-btn v-if="mobile ? route.path !== '/' : !esPantallaDeMenu" icon="mdi-arrow-left" title="Volver" @click="volver" />
      <!-- En el celular no hay menú lateral: el logo va en la barra del inicio, junto al nombre. -->
      <v-avatar v-else-if="mobile" size="36" rounded="lg" class="ml-3">
        <v-img :src="urlIcono(empresa.empresa?.logo)" :alt="nombreApp" />
      </v-avatar>
    </template>
    <v-app-bar-title>{{ titulo }}</v-app-bar-title>
    <template #append>
      <v-btn v-if="verSync" icon :title="tituloSync" :loading="sync.ocupado" @click="sincronizar">
        <v-badge :model-value="sync.debeRecordar" color="warning" dot>
          <v-icon>mdi-cloud-sync-outline</v-icon>
        </v-badge>
      </v-btn>
      <v-btn
        :icon="esOscuro ? 'mdi-weather-sunny' : 'mdi-weather-night'"
        :title="esOscuro ? 'Tema claro' : 'Tema oscuro'"
        @click="cambiarTema"
      />
      <v-menu location="bottom end">
        <template #activator="{ props: activador }">
          <v-btn v-bind="activador" icon title="Mi cuenta" class="mr-1">
            <v-avatar color="secondary" size="34" class="text-body-medium font-weight-bold">{{ auth.iniciales }}</v-avatar>
          </v-btn>
        </template>
        <v-card min-width="240">
          <v-card-item :title="auth.usuario?.nombre" :subtitle="`@${auth.usuario?.usuario} · ${auth.usuario?.rolNombre}`" />
          <v-divider />
          <v-list density="comfortable">
            <v-list-item prepend-icon="mdi-lock-reset" title="Cambiar contraseña" to="/cambiar-clave" />
            <v-list-item prepend-icon="mdi-logout" title="Cerrar sesión" @click="salir" />
          </v-list>
        </v-card>
      </v-menu>
    </template>
  </v-app-bar>

  <v-main>
    <v-container class="contenido py-4 py-md-6">
      <!-- La clave obliga a recrear la página al cambiar de ruta (p. ej. de "nuevo" a editar). -->
      <router-view :key="route.fullPath" />
    </v-container>
  </v-main>

  <v-bottom-navigation v-if="mobile" grow color="primary" :model-value="enMas ? 'mas' : rutaMenuActiva" mandatory>
    <v-btn v-for="opcion in opcionesBarra" :key="opcion.ruta" :value="opcion.ruta" :to="opcion.ruta">
      <v-icon>{{ opcion.icono }}</v-icon>
      <span>{{ opcion.titulo }}</span>
    </v-btn>
    <v-menu v-if="opcionesMas.length" location="top end">
      <template #activator="{ props: activador }">
        <v-btn v-bind="activador" value="mas">
          <v-icon>mdi-dots-horizontal</v-icon>
          <span>Más</span>
        </v-btn>
      </template>
      <v-list density="comfortable" min-width="200">
        <v-list-item v-for="opcion in opcionesMas" :key="opcion.ruta" :to="opcion.ruta" :prepend-icon="opcion.icono" :title="opcion.titulo" />
      </v-list>
    </v-menu>
  </v-bottom-navigation>
</template>

<style scoped>
.contenido {
  max-width: 1100px;
}
</style>
