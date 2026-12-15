<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CONCEPTOS_PAGO } from '@/core/nomina-engine'
import CampoPesos from '@/core/components/CampoPesos.vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha } from '@/core/utils/fechas'
import { NOMBRES_PAGO } from '../etiquetas'
import { pagosDeContrato } from '../repository'
import type { PagoPrestacionRegistro } from '../schema'
import { eliminarPago, registrarPago, type DatosPago } from '../servicio'

/** Prestaciones ya pagadas de un contrato: se descuentan al liquidar. */
const props = defineProps<{ contratoId: number; puedeEditar: boolean }>()
const emit = defineEmits<{ cambio: [] }>()
const { notificar } = useNotificacion()

const pagos = ref<PagoPrestacionRegistro[]>([])
const dialogo = ref(false)
const datos = ref<DatosPago>(vacio())
const error = ref('')
const guardando = ref(false)
const conceptos = CONCEPTOS_PAGO.map((c) => ({ title: NOMBRES_PAGO[c], value: c }))

function vacio(): DatosPago {
  const anio = new Date().getFullYear()
  return { contratoId: props.contratoId, concepto: 'prima', desde: `${anio}-01-01`, hasta: `${anio}-06-30`, valor: 0, dias: null, fechaPago: null, nota: null }
}

async function cargar() {
  pagos.value = props.contratoId ? await pagosDeContrato(props.contratoId) : []
}
watch(() => props.contratoId, cargar, { immediate: true })

const manuales = computed(() => pagos.value.filter((p) => p.origen === 'manual'))
const deLiquidaciones = computed(() => pagos.value.filter((p) => p.origen !== 'manual'))

function abrir() {
  datos.value = vacio()
  error.value = ''
  dialogo.value = true
}

async function guardar() {
  error.value = ''
  guardando.value = true
  try {
    await registrarPago({ ...datos.value, dias: datos.value.dias === null || String(datos.value.dias) === '' ? null : Number(datos.value.dias) })
    notificar('Pago registrado')
    dialogo.value = false
    await cargar()
    emit('cambio')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}

async function borrar(id: number) {
  try {
    await eliminarPago(id)
    notificar('Pago borrado')
    await cargar()
    emit('cambio')
  } catch (e) {
    notificar(mensajeError(e), 'error')
  }
}

const describir = (p: PagoPrestacionRegistro) =>
  `${formatearFecha(p.desde)} a ${formatearFecha(p.hasta)}${p.dias ? ` · ${p.dias.toLocaleString('es-CO')} días` : ''}${p.nota ? ` · ${p.nota}` : ''}`
</script>

<template>
  <v-card>
    <v-card-item prepend-icon="mdi-cash-check">
      <v-card-title class="text-wrap">Prestaciones ya pagadas</v-card-title>
      <v-card-subtitle class="text-wrap">Se descuentan de la liquidación del mismo período</v-card-subtitle>
      <template v-if="puedeEditar" #append>
        <v-btn variant="tonal" size="small" prepend-icon="mdi-plus" @click="abrir">Registrar</v-btn>
      </template>
    </v-card-item>
    <v-card-text class="pt-0">
      <div v-if="!pagos.length" class="text-medium-emphasis">No hay pagos registrados. Si ya pagaste la prima de junio u otra prestación por fuera de la app, regístrala aquí.</div>
      <v-list v-else density="compact" lines="two" class="py-0 bg-transparent">
        <v-list-item v-for="p in [...manuales, ...deLiquidaciones]" :key="p.id" class="px-0">
          <v-list-item-title>{{ NOMBRES_PAGO[p.concepto] }} · {{ formatearPesos(p.valor) }}</v-list-item-title>
          <v-list-item-subtitle>{{ describir(p) }}{{ p.origen === 'liquidacion' ? ' · por liquidación oficial' : p.origen === 'nomina' ? ` · con la ${p.nota?.toLowerCase() ?? 'nómina'}` : '' }}</v-list-item-subtitle>
          <template v-if="puedeEditar && p.origen === 'manual'" #append>
            <v-btn icon="mdi-delete-outline" size="small" variant="text" title="Borrar pago" @click="borrar(p.id)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card-text>
  </v-card>

  <v-dialog v-model="dialogo" max-width="480" scrollable>
    <v-card title="Registrar pago de prestaciones">
      <v-card-text class="d-flex flex-column ga-2">
        <v-select v-model="datos.concepto" :items="conceptos" label="Concepto" />
        <div class="text-body-small text-medium-emphasis">Período que cubre el pago (p. ej. la prima del primer semestre: 1 ene a 30 jun).</div>
        <v-row density="compact">
          <v-col cols="6"><v-text-field v-model="datos.desde" label="Desde" type="date" /></v-col>
          <v-col cols="6"><v-text-field v-model="datos.hasta" label="Hasta" type="date" /></v-col>
        </v-row>
        <CampoPesos v-model="datos.valor" label="Valor pagado" />
        <v-text-field v-if="datos.concepto === 'vacaciones'" v-model.number="datos.dias" label="Días de vacaciones pagados" type="number" min="0" step="0.01" />
        <v-text-field v-model="datos.fechaPago" label="Fecha de pago (opcional)" type="date" />
        <v-text-field v-model="datos.nota" label="Nota (opcional)" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="dialogo = false">Cancelar</v-btn>
        <v-btn color="primary" variant="flat" :loading="guardando" @click="guardar">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
