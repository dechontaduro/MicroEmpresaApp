<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/core/components/AppLayout.vue'
import NotificacionGlobal from '@/core/components/NotificacionGlobal.vue'
import { useBaseDatosStore } from '@/core/db/store'

const baseDatos = useBaseDatosStore()
const router = useRouter()
const route = useRoute()
const rutaLista = ref(false)

onMounted(async () => {
  await baseDatos.iniciar()
  await router.isReady()
  rutaLista.value = true
})

async function reintentar() {
  await baseDatos.iniciar()
  if (baseDatos.estado === 'lista') router.replace(route.fullPath)
}
</script>

<template>
  <v-app>
    <div v-if="baseDatos.estado === 'error'" class="d-flex align-center justify-center fill-height pa-6">
      <v-alert type="error" variant="tonal" max-width="520" title="No se pudo abrir la base de datos">
        {{ baseDatos.error }}
        <template #append>
          <v-btn variant="text" @click="reintentar">Reintentar</v-btn>
        </template>
      </v-alert>
    </div>

    <div v-else-if="baseDatos.estado !== 'lista' || !rutaLista" class="d-flex flex-column align-center justify-center fill-height ga-4 pa-8">
      <v-progress-circular indeterminate color="primary" size="56" />
      <div class="text-medium-emphasis">Abriendo la base de datos…</div>
    </div>

    <v-main v-else-if="route.meta.sinMarco">
      <router-view :key="route.path" />
    </v-main>

    <AppLayout v-else />

    <NotificacionGlobal />
  </v-app>
</template>
