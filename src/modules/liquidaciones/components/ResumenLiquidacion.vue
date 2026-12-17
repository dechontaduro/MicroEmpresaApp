<script setup lang="ts">
import { computed } from 'vue'
import type { ConceptoLiquidacion } from '@/core/nomina-engine'
import LineaValor from '@/core/components/LineaValor.vue'
import { formatearPesos } from '@/core/utils/dinero'
import { formatearFecha } from '@/core/utils/fechas'
import { CONCEPTOS_PRESTACION, nombreConcepto } from '../etiquetas'

/** Detalle de una liquidación (calculada o guardada), agrupado por secciones. */
export interface Linea {
  id?: number
  valorCalculado?: number | null
  concepto: ConceptoLiquidacion
  tipo: 'devengo' | 'deduccion' | 'aporte_empleador'
  valor: number
  dias?: number | null
  periodo?: string | null
  descontado?: number | null
  explicacion: string
}

const props = defineProps<{
  lineas: Linea[]
  totales: { devengado: number; deducciones: number; neto: number; aportesEmpleador: number }
  desde: string
  hasta: string
  dias: number
  diasVacacionesPendientes: number
  verDetalle: boolean
  /** Muestra el lápiz para cambiar a mano los valores (solo simulaciones guardadas). */
  editable?: boolean
}>()
const emit = defineEmits<{ editar: [linea: Linea] }>()

const salario = computed(() => props.lineas.filter((l) => l.tipo === 'devengo' && !CONCEPTOS_PRESTACION.includes(l.concepto)))
const prestaciones = computed(() => props.lineas.filter((l) => l.tipo === 'devengo' && CONCEPTOS_PRESTACION.includes(l.concepto)))
const deducciones = computed(() => props.lineas.filter((l) => l.tipo === 'deduccion'))
const aportes = computed(() => props.lineas.filter((l) => l.tipo === 'aporte_empleador'))

const secciones = computed(() =>
  [
    { titulo: 'Salario pendiente', lineas: salario.value, signo: '' },
    { titulo: 'Prestaciones sociales', lineas: prestaciones.value, signo: '' },
    { titulo: 'Deducciones', lineas: deducciones.value, signo: '− ' },
  ].filter((s) => s.lineas.length),
)

function etiqueta(l: Linea) {
  const extra = [l.periodo, l.concepto === 'vacaciones_compensadas' && l.dias != null ? `${l.dias.toLocaleString('es-CO')} días` : null].filter(Boolean)
  return `${nombreConcepto(l.concepto)}${extra.length ? ` (${extra.join(', ')})` : ''}`
}
</script>

<template>
  <v-card>
    <v-card-text>
      <div class="d-flex flex-wrap ga-1 mb-2">
        <v-chip size="small" variant="tonal">{{ formatearFecha(desde) }} a {{ formatearFecha(hasta) }}</v-chip>
        <v-chip size="small" variant="tonal">{{ dias }} días</v-chip>
        <v-chip size="small" variant="tonal">Vacaciones pendientes: {{ diasVacacionesPendientes.toLocaleString('es-CO') }} días</v-chip>
      </div>

      <template v-for="s in secciones" :key="s.titulo">
        <div class="text-title-small mt-3 mb-1">{{ s.titulo }}</div>
        <LineaValor
          v-for="(l, i) in s.lineas"
          :key="l.id ?? i"
          :etiqueta="etiqueta(l)"
          :valor="l.valor"
          :signo="s.signo"
          :valor-calculado="l.valorCalculado"
          :editable="editable && l.id !== undefined"
          :detalle="verDetalle ? l.explicacion : null"
          @editar="emit('editar', l)"
        >
          <div v-if="l.descontado && !verDetalle" class="text-body-small text-medium-emphasis">Se descontaron {{ formatearPesos(l.descontado) }} ya pagados</div>
        </LineaValor>
      </template>
      <div v-if="!secciones.length" class="text-medium-emphasis">No hay valores por liquidar.</div>

      <v-divider class="my-3" />
      <div class="d-flex justify-space-between"><span>Total devengado</span><span>{{ formatearPesos(totales.devengado) }}</span></div>
      <div v-if="totales.deducciones" class="d-flex justify-space-between"><span>Total deducciones</span><span>− {{ formatearPesos(totales.deducciones) }}</span></div>
      <div class="d-flex justify-space-between text-title-large font-weight-bold mt-2">
        <span>Neto a pagar</span>
        <span>{{ formatearPesos(totales.neto) }}</span>
      </div>

      <template v-if="aportes.length">
        <div class="text-title-small mt-4 mb-1">Aportes de la empresa <span class="text-medium-emphasis text-body-small">(no se descuentan)</span></div>
        <LineaValor
          v-for="(l, i) in aportes"
          :key="l.id ?? i"
          :etiqueta="etiqueta(l)"
          :valor="l.valor"
          :valor-calculado="l.valorCalculado"
          :editable="editable && l.id !== undefined"
          :detalle="verDetalle ? l.explicacion : null"
          @editar="emit('editar', l)"
        />
      </template>
    </v-card-text>
  </v-card>
</template>
