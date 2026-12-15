<script setup lang="ts">
import { computed } from 'vue'
import { formatearPesos } from '@/core/utils/dinero'
import type { NominaEmpleado, NominaLinea } from '../schema'

/** Tarjeta "Totales del mes": se usa en la nómina y en el inicio. */
const props = withDefaults(
  defineProps<{
    filas: NominaEmpleado[]
    lineas: NominaLinea[]
    titulo?: string
    subtitulo?: string
  }>(),
  { titulo: 'Totales del mes', subtitulo: undefined },
)

const suma = (campo: 'devengado' | 'deducciones' | 'neto' | 'aportesEmpleador' | 'provisiones') => props.filas.reduce((s, f) => s + f[campo], 0)
const totales = computed(() => [
  { etiqueta: 'Devengado', valor: suma('devengado') },
  { etiqueta: 'Deducciones', valor: -suma('deducciones') },
  { etiqueta: 'Neto a pagar', valor: suma('neto'), destacado: true },
  { etiqueta: 'Aportes de la empresa', valor: suma('aportesEmpleador') },
  { etiqueta: 'Provisiones (informativo)', valor: suma('provisiones') },
  { etiqueta: 'Costo total', valor: suma('devengado') + suma('aportesEmpleador') + suma('provisiones'), destacado: true },
])
const recobros = computed(() => {
  const total = (pagador: string) => props.lineas.filter((l) => l.pagador === pagador).reduce((t, l) => t + l.valor, 0)
  return { eps: total('eps'), arl: total('arl') }
})
</script>

<template>
  <v-card>
    <v-card-item prepend-icon="mdi-sigma" :title="titulo" :subtitle="subtitulo ?? `${filas.length} empleados`">
      <template v-if="$slots.append" #append><slot name="append" /></template>
    </v-card-item>
    <v-card-text class="pt-0">
      <div v-for="t in totales" :key="t.etiqueta" class="d-flex justify-space-between py-1" :class="{ 'font-weight-bold': t.destacado }">
        <span>{{ t.etiqueta }}</span>
        <span>{{ formatearPesos(t.valor) }}</span>
      </div>
      <div v-if="recobros.eps || recobros.arl" class="text-body-small text-medium-emphasis mt-2">
        Incluye incapacidades o licencias por recobrar: {{ recobros.eps ? `EPS ${formatearPesos(recobros.eps)}` : '' }}{{ recobros.eps && recobros.arl ? ' · ' : '' }}{{ recobros.arl ? `ARL ${formatearPesos(recobros.arl)}` : '' }}.
      </div>
    </v-card-text>
    <slot name="acciones" />
  </v-card>
</template>
