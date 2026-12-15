<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatearPesos } from '@/core/utils/dinero'
import { formatearFecha } from '@/core/utils/fechas'
import { useEmpresaStore } from '@/modules/parametros/store'
import { nombreMes } from '../cierres'
import { NOMBRES_CONCEPTO, NOMBRES_PAGADOR } from '../etiquetas'
import { lineasDeEmpleados, obtenerEmpleadoNomina, obtenerNomina } from '../repository'
import type { Nomina, NominaEmpleado, NominaLinea } from '../schema'

const props = defineProps<{ id: number; contratoId: number }>()
const empresa = useEmpresaStore()

const nomina = ref<Nomina | null>(null)
const fila = ref<NominaEmpleado | null>(null)
const lineas = ref<NominaLinea[]>([])
const cargando = ref(true)
const verDetalle = ref(false)

onMounted(async () => {
  await empresa.cargar()
  nomina.value = await obtenerNomina(props.id)
  fila.value = await obtenerEmpleadoNomina(props.id, props.contratoId)
  if (fila.value) lineas.value = await lineasDeEmpleados([fila.value.id])
  cargando.value = false
})

const de = (tipo: NominaLinea['tipo']) => lineas.value.filter((l) => l.tipo === tipo)
const total = (tipo: NominaLinea['tipo']) => de(tipo).reduce((s, l) => s + l.valor, 0)

const dias = computed(() => {
  const d = fila.value?.dias
  if (!d) return []
  return [
    { etiqueta: 'Días del período', valor: d.periodo },
    { etiqueta: 'Trabajados', valor: d.laborados },
    { etiqueta: 'Vacaciones', valor: d.vacaciones },
    { etiqueta: 'Incapacidad', valor: d.incapacidad },
    { etiqueta: 'Licencia remunerada', valor: d.licenciaRemunerada },
    { etiqueta: 'Licencia de maternidad/paternidad', valor: d.licenciaMaternidadPaternidad },
    { etiqueta: 'Licencia no remunerada', valor: d.licenciaNoRemunerada },
  ].filter((x, i) => i < 2 || x.valor)
})

function imprimir() {
  window.print()
}

function etiquetaDias(l: NominaLinea) {
  return l.dias ? ` (${l.dias} ${l.dias === 1 ? 'día' : 'días'})` : ''
}
</script>

<template>
  <v-skeleton-loader v-if="cargando" type="card" />
  <v-alert v-else-if="!nomina || !fila" type="warning" variant="tonal" text="No se encontró el desprendible.">
    <template #append><v-btn to="/nomina">Volver</v-btn></template>
  </v-alert>

  <div v-else class="d-flex flex-column ga-4">
    <div class="d-flex justify-end ga-2 no-imprimir">
      <v-btn variant="tonal" prepend-icon="mdi-printer-outline" @click="imprimir">Imprimir o guardar PDF</v-btn>
    </div>

    <v-card>
      <v-card-text>
        <div class="d-flex justify-space-between flex-wrap ga-2 mb-3">
          <div>
            <div class="text-title-medium font-weight-bold">{{ empresa.empresa?.nombre }}</div>
            <div class="text-body-small text-medium-emphasis">{{ empresa.empresa?.tipoDocumento }} {{ empresa.empresa?.documento }}</div>
          </div>
          <div class="text-right">
            <div class="text-title-small">Comprobante de pago</div>
            <div class="text-body-small text-medium-emphasis">{{ nombreMes(nomina.anio, nomina.mes) }}{{ nomina.estado === 'borrador' ? ' · borrador' : '' }}</div>
          </div>
        </div>
        <v-divider class="mb-3" />
        <div class="text-title-medium">{{ fila.nombre }}</div>
        <div class="text-body-medium text-medium-emphasis">{{ fila.documento }} · {{ fila.cargo }}</div>
        <div class="text-body-small text-medium-emphasis">Período: {{ formatearFecha(fila.desde) }} a {{ formatearFecha(fila.hasta) }}</div>
        <div class="d-flex flex-wrap ga-1 mt-2">
          <v-chip v-for="d in dias" :key="d.etiqueta" size="small" variant="tonal">{{ d.etiqueta }}: {{ d.valor }}</v-chip>
        </div>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item title="Devengado" />
      <v-card-text class="pt-0">
        <div v-for="l in de('devengo')" :key="l.id" class="py-1">
          <div class="d-flex justify-space-between">
            <span>{{ NOMBRES_CONCEPTO[l.concepto] }}{{ etiquetaDias(l) }}</span>
            <span>{{ formatearPesos(l.valor) }}</span>
          </div>
          <div v-if="verDetalle" class="text-body-small text-medium-emphasis">
            {{ l.explicacion }}{{ l.pagador && l.pagador !== 'empleador' ? ` · ${NOMBRES_PAGADOR[l.pagador]}` : '' }}
          </div>
        </div>
        <v-divider class="my-2" />
        <div class="d-flex justify-space-between font-weight-medium"><span>Total devengado</span><span>{{ formatearPesos(total('devengo')) }}</span></div>
      </v-card-text>

      <v-card-item title="Deducciones" class="pt-0" />
      <v-card-text class="pt-0">
        <div v-for="l in de('deduccion')" :key="l.id" class="py-1">
          <div class="d-flex justify-space-between">
            <span>{{ NOMBRES_CONCEPTO[l.concepto] }}{{ l.porcentaje ? ` (${l.porcentaje.toLocaleString('es-CO')} %)` : '' }}</span>
            <span>− {{ formatearPesos(l.valor) }}</span>
          </div>
          <div v-if="verDetalle" class="text-body-small text-medium-emphasis">{{ l.explicacion }}</div>
        </div>
        <div v-if="!de('deduccion').length" class="text-medium-emphasis">Sin deducciones</div>
        <v-divider class="my-2" />
        <div class="d-flex justify-space-between font-weight-medium"><span>Total deducciones</span><span>− {{ formatearPesos(total('deduccion')) }}</span></div>
      </v-card-text>

      <v-divider />
      <v-card-text>
        <div class="d-flex justify-space-between text-title-large font-weight-bold">
          <span>Neto a pagar</span>
          <span>{{ formatearPesos(fila.neto) }}</span>
        </div>
        <div v-if="fila.periodicidadPago === 'quincenal'" class="mt-2">
          <div class="d-flex justify-space-between"><span>Primera quincena</span><span>{{ formatearPesos(fila.pagoPrimeraQuincena) }}</span></div>
          <div class="d-flex justify-space-between"><span>Segunda quincena</span><span>{{ formatearPesos(fila.neto - fila.pagoPrimeraQuincena) }}</span></div>
        </div>
      </v-card-text>
    </v-card>

    <div class="no-imprimir">
      <v-switch v-model="verDetalle" color="primary" inset label="Ver cómo se calculó cada valor" hide-details />
    </div>

    <v-card class="no-imprimir">
      <v-card-item title="Para la empresa" subtitle="No se descuenta al empleado" />
      <v-card-text class="pt-0">
        <div class="text-title-small mb-1">Aportes</div>
        <div v-for="l in de('aporte_empleador')" :key="l.id" class="py-1">
          <div class="d-flex justify-space-between"><span>{{ NOMBRES_CONCEPTO[l.concepto] }}</span><span>{{ formatearPesos(l.valor) }}</span></div>
          <div v-if="verDetalle" class="text-body-small text-medium-emphasis">{{ l.explicacion }}</div>
        </div>
        <div v-if="fila.exonerado" class="text-body-small text-medium-emphasis">Exonerado de salud de la empresa, ICBF y SENA (art. 114-1 E.T.).</div>
        <div class="text-title-small mt-3 mb-1">Provisiones del mes (informativo)</div>
        <div v-for="l in de('provision')" :key="l.id" class="py-1">
          <div class="d-flex justify-space-between"><span>{{ NOMBRES_CONCEPTO[l.concepto] }}</span><span>{{ formatearPesos(l.valor) }}</span></div>
          <div v-if="verDetalle" class="text-body-small text-medium-emphasis">{{ l.explicacion }}</div>
        </div>
        <div v-if="fila.ibc" class="text-body-small text-medium-emphasis mt-3">
          IBC salud y pensión {{ formatearPesos(fila.ibc.saludPension) }} · ARL {{ formatearPesos(fila.ibc.arl) }} · parafiscales {{ formatearPesos(fila.ibc.parafiscales) }}
        </div>
      </v-card-text>
    </v-card>
  </div>
</template>
