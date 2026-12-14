<script setup lang="ts">
import { onMounted } from 'vue'
import AppLayout from '@/core/components/AppLayout.vue'
import { useBaseDatosStore } from '@/core/db/store'

const baseDatos = useBaseDatosStore()
onMounted(() => baseDatos.iniciar())
</script>

<template>
  <v-app>
    <div v-if="baseDatos.estado === 'cargando' || baseDatos.estado === 'inicial'" class="d-flex flex-column align-center justify-center fill-height ga-4 pa-8">
      <v-progress-circular indeterminate color="primary" size="56" />
      <div class="text-medium-emphasis">Abriendo la base de datos…</div>
    </div>

    <div v-else-if="baseDatos.estado === 'error'" class="d-flex align-center justify-center fill-height pa-6">
      <v-alert type="error" variant="tonal" max-width="520" title="No se pudo abrir la base de datos">
        {{ baseDatos.error }}
        <template #append>
          <v-btn variant="text" @click="baseDatos.iniciar()">Reintentar</v-btn>
        </template>
      </v-alert>
    </div>

    <AppLayout v-else />
  </v-app>
</template>
