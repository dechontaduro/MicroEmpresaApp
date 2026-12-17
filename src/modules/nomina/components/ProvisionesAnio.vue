<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatearPesos } from '@/core/utils/dinero'
import { CONCEPTOS_PROVISION, NOMBRES_PROVISION, totalPagado, totalProvisionado, type ProvisionesAnio } from '../provisiones'

const props = defineProps<{ datos: ProvisionesAnio }>()

const verEmpleados = ref(false)
const miles = (v: number) => (v ? v.toLocaleString('es-CO') : '—')
const nombreCorto = (mes: number) => new Date(2000, mes - 1, 1).toLocaleDateString('es-CO', { month: 'short' }).replace('.', '')

const subtitulo = computed(() => {
  const m = props.datos.meses
  if (!m.length) return 'Sin nóminas en el año'
  const rango = m.length === 1 ? nombreCorto(m[0]!.mes) : `${nombreCorto(m[0]!.mes)} a ${nombreCorto(m.at(-1)!.mes)}`
  const borradores = m.filter((x) => x.estado === 'borrador').length
  return `${m.length} ${m.length === 1 ? 'nómina' : 'nóminas'} (${rango})${borradores ? ` · ${borradores} en borrador` : ''}`
})

const total = computed(() => {
  const provisionado = totalProvisionado(props.datos.totales)
  const pagado = totalPagado(props.datos.totales)
  return { provisionado, pagado, saldo: provisionado - pagado }
})
</script>

<template>
  <v-card>
    <v-card-item prepend-icon="mdi-piggy-bank-outline" :title="`Provisiones ${datos.anio}`" :subtitle="subtitulo" />
    <v-card-text class="pa-0">
      <v-table density="compact" class="tabla-provisiones">
        <thead>
          <tr>
            <th>Concepto</th>
            <th class="text-right">Provisionado</th>
            <th class="text-right">Pagado</th>
            <th class="text-right">Saldo</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in CONCEPTOS_PROVISION" :key="c">
            <td>{{ NOMBRES_PROVISION[c] }}</td>
            <td class="text-right">{{ miles(datos.totales[c].provisionado) }}</td>
            <td class="text-right">{{ miles(datos.totales[c].pagado) }}</td>
            <td class="text-right">{{ miles(datos.totales[c].provisionado - datos.totales[c].pagado) }}</td>
          </tr>
          <tr class="font-weight-bold">
            <td>Total</td>
            <td class="text-right">{{ miles(total.provisionado) }}</td>
            <td class="text-right">{{ miles(total.pagado) }}</td>
            <td class="text-right">{{ miles(total.saldo) }}</td>
          </tr>
        </tbody>
      </v-table>

      <v-expand-transition>
        <v-table v-if="verEmpleados" density="compact" class="tabla-provisiones">
          <thead>
            <tr>
              <th>Empleado</th>
              <th class="text-right">Provisionado</th>
              <th class="text-right">Pagado</th>
              <th class="text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in datos.empleados" :key="e.contratoId">
              <td>{{ e.nombre }}</td>
              <td class="text-right">{{ miles(totalProvisionado(e.conceptos)) }}</td>
              <td class="text-right">{{ miles(totalPagado(e.conceptos)) }}</td>
              <td class="text-right">{{ miles(totalProvisionado(e.conceptos) - totalPagado(e.conceptos)) }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-expand-transition>

      <div class="text-body-small text-medium-emphasis px-4 pt-3">
        Saldo estimado de lo que se debe a los empleados por prestaciones del año ({{ formatearPesos(total.saldo) }}). Lo exacto sale de la
        liquidación.
      </div>
    </v-card-text>
    <v-card-actions v-if="datos.empleados.length">
      <v-btn color="primary" :append-icon="verEmpleados ? 'mdi-chevron-up' : 'mdi-chevron-down'" @click="verEmpleados = !verEmpleados">
        {{ verEmpleados ? 'Ocultar empleados' : 'Ver por empleado' }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>

<style scoped>
.tabla-provisiones :deep(th),
.tabla-provisiones :deep(td) {
  padding-inline: 6px !important;
  font-size: 0.8125rem;
  white-space: nowrap;
}
.tabla-provisiones :deep(th:first-child),
.tabla-provisiones :deep(td:first-child) {
  padding-inline-start: 16px !important;
  white-space: normal;
}
.tabla-provisiones :deep(th:last-child),
.tabla-provisiones :deep(td:last-child) {
  padding-inline-end: 16px !important;
}
</style>
