<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatearPesos } from '@/core/utils/dinero'
import { formatearFecha } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { ESTADOS, NOMBRES_TIPO } from '../etiquetas'
import { listarLiquidaciones } from '../repository'
import type { EstadoLiquidacion, Liquidacion } from '../schema'

const puedeEditar = useAuthStore().puede('liquidaciones', 'editar')
const lista = ref<Liquidacion[]>([])
const cargando = ref(true)
const filtro = ref<'todas' | EstadoLiquidacion>('todas')

onMounted(async () => {
  lista.value = await listarLiquidaciones()
  cargando.value = false
})

const visibles = computed(() => (filtro.value === 'todas' ? lista.value : lista.value.filter((l) => l.estado === filtro.value)))
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Liquidaciones</div>
      <v-btn v-if="puedeEditar" color="primary" prepend-icon="mdi-plus" to="/liquidaciones/nueva">Nueva</v-btn>
    </div>
    <div class="text-body-medium text-medium-emphasis mt-n2">Cesantías, intereses, prima y vacaciones: anual, parcial o al retiro.</div>

    <v-chip-group v-model="filtro" mandatory selected-class="text-primary">
      <v-chip value="todas" variant="outlined">Todas</v-chip>
      <v-chip value="oficial" variant="outlined">Oficiales</v-chip>
      <v-chip value="simulacion" variant="outlined">Simulaciones</v-chip>
      <v-chip value="reemplazada" variant="outlined">Reemplazadas</v-chip>
    </v-chip-group>

    <v-skeleton-loader v-if="cargando" type="list-item-two-line@3" />
    <v-card v-else-if="!visibles.length" class="pa-6 text-center">
      <v-icon size="48" color="primary" class="mb-2">mdi-calculator-variant-outline</v-icon>
      <div class="text-title-medium mb-1">{{ lista.length ? 'No hay liquidaciones con este filtro' : 'Aún no hay liquidaciones' }}</div>
      <div v-if="!lista.length" class="text-body-medium text-medium-emphasis">Calcula cuánto se le debe a un empleado y guárdalo como simulación u oficial.</div>
    </v-card>
    <v-card v-else>
      <v-list lines="two">
        <template v-for="(l, i) in visibles" :key="l.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="`/liquidaciones/${l.id}`">
            <template #prepend>
              <v-avatar :color="ESTADOS[l.estado].color" variant="tonal" :icon="ESTADOS[l.estado].icono" />
            </template>
            <v-list-item-title class="font-weight-medium">{{ l.nombre }}</v-list-item-title>
            <v-list-item-subtitle>
              {{ NOMBRES_TIPO[l.tipo] }} · {{ formatearFecha(l.desde) }} a {{ formatearFecha(l.hasta) }} · {{ ESTADOS[l.estado].texto }}{{ l.version ? ` v${l.version}` : '' }}
            </v-list-item-subtitle>
            <template #append>
              <div class="text-right" :class="{ 'text-medium-emphasis': l.estado === 'reemplazada' }">
                <div class="text-body-medium font-weight-medium">{{ formatearPesos(l.neto) }}</div>
                <div class="text-body-small text-medium-emphasis">neto</div>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
  </div>
</template>
