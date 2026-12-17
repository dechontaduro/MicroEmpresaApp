<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listarAuditoria } from '@/modules/auditoria/repository'
import type { RegistroAuditoria } from '@/modules/auditoria/schema'
import { describirEvento, etiquetaModulo } from '@/modules/auditoria/etiquetas'

const eventos = ref<RegistroAuditoria[]>([])
const cargando = ref(true)

onMounted(async () => {
  eventos.value = await listarAuditoria(300)
  cargando.value = false
})

/** Agrupa por día para mostrar encabezados de fecha. */
const porDia = computed(() => {
  const grupos = new Map<string, RegistroAuditoria[]>()
  for (const e of eventos.value) {
    const texto = new Date(e.fecha).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const dia = texto.charAt(0).toUpperCase() + texto.slice(1)
    grupos.set(dia, [...(grupos.get(dia) ?? []), e])
  }
  return [...grupos.entries()]
})

function icono(accion: string) {
  if (accion.includes('fallido') || accion === 'bloqueo') return { icono: 'mdi-alert-circle-outline', color: 'error' }
  if (accion === 'ingreso' || accion === 'salida') return { icono: 'mdi-login', color: 'primary' }
  if (accion.includes('clave')) return { icono: 'mdi-key-outline', color: 'warning' }
  if (accion === 'editar_valor' || accion === 'restaurar_valor') return { icono: 'mdi-pencil-circle-outline', color: 'warning' }
  return { icono: 'mdi-pencil-outline', color: 'secondary' }
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="text-medium-emphasis">Últimas 300 acciones registradas en esta base.</div>
    <v-skeleton-loader v-if="cargando" type="list-item-two-line@5" />
    <v-card v-for="[dia, lista] in porDia" v-else :key="dia">
      <v-card-subtitle class="pt-3">{{ dia }}</v-card-subtitle>
      <v-list density="comfortable" lines="two">
        <v-list-item v-for="e in lista" :key="e.id">
          <template #prepend>
            <v-avatar :color="icono(e.accion).color" variant="tonal" size="36">
              <v-icon size="20">{{ icono(e.accion).icono }}</v-icon>
            </v-avatar>
          </template>
          <v-list-item-title class="text-wrap">{{ describirEvento(e) }}</v-list-item-title>
          <v-list-item-subtitle>
            {{ new Date(e.fecha).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) }}
            · {{ e.usuario ? `@${e.usuario}` : 'Sin sesión' }} · {{ etiquetaModulo(e.modulo) }}
          </v-list-item-subtitle>
        </v-list-item>
      </v-list>
    </v-card>
    <v-card v-if="!cargando && !eventos.length" variant="tonal" class="pa-6 text-center">Todavía no hay actividad.</v-card>
  </div>
</template>
