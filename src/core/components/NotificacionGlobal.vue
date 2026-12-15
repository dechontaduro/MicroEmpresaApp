<script setup lang="ts">
import { useNotificacion } from '@/core/composables/useNotificacion'

const { estado } = useNotificacion()
</script>

<template>
  <v-snackbar v-model="estado.visible" :color="estado.color" timeout="3500" location="bottom">
    {{ estado.texto }}
  </v-snackbar>
</template>
