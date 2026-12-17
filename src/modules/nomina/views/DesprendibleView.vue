<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DialogoEditarValor from '@/core/components/DialogoEditarValor.vue'
import LineaValor from '@/core/components/LineaValor.vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { useEmpresaStore } from '@/modules/parametros/store'
import { nombreMes } from '../cierres'
import { NOMBRES_CONCEPTO, NOMBRES_PAGADOR } from '../etiquetas'
import { lineasDeEmpleados, obtenerEmpleadoNomina, obtenerNomina } from '../repository'
import type { Nomina, NominaEmpleado, NominaLinea } from '../schema'
import { editarValorNomina, fechaPago, type Quincena } from '../servicio'

const props = defineProps<{ id: number; contratoId: number; pago?: Quincena }>()
const empresa = useEmpresaStore()

const nomina = ref<Nomina | null>(null)
const fila = ref<NominaEmpleado | null>(null)
const lineas = ref<NominaLinea[]>([])
const cargando = ref(true)
const verDetalle = ref(false)
const pedido = ref<Quincena>(props.pago ?? 'segunda')

const quincenal = computed(() => fila.value?.periodicidadPago === 'quincenal')
/** Quien cobra por mes tiene un solo recibo: el de fin de mes. */
const recibo = computed<Quincena | 'mes'>(() => (!quincenal.value ? 'mes' : pedido.value))
const mesTexto = computed(() => (nomina.value ? nombreMes(nomina.value.anio, nomina.value.mes) : ''))
const tituloRecibo = computed(() =>
  recibo.value === 'mes' ? mesTexto.value : `${recibo.value === 'primera' ? '1.ª' : '2.ª'} quincena de ${mesTexto.value}`,
)
const fechaDePago = computed(() => (nomina.value ? fechaPago(nomina.value, recibo.value === 'primera' ? 'primera' : 'segunda') : ''))
/** Período que cubre el recibo: la primera quincena va hasta el 15. */
const periodo = computed(() => {
  const f = fila.value
  if (!f?.desde || !f.hasta) return null
  const dia15 = `${f.desde.slice(0, 7)}-15`
  if (recibo.value === 'primera') return { desde: f.desde, hasta: f.hasta < dia15 ? f.hasta : dia15 }
  if (recibo.value === 'segunda') {
    const dia16 = `${f.desde.slice(0, 7)}-16`
    return { desde: f.desde > dia16 ? f.desde : dia16, hasta: f.hasta }
  }
  return { desde: f.desde, hasta: f.hasta }
})
const segunda = computed(() => (fila.value ? fila.value.neto - fila.value.pagoPrimeraQuincena : 0))

function cambiarRecibo(q: Quincena | 'mes') {
  if (q === 'mes') return
  pedido.value = q
  history.replaceState(history.state, '', `#/nomina/${props.id}/empleado/${props.contratoId}?pago=${q}`)
}

async function cargar() {
  nomina.value = await obtenerNomina(props.id)
  fila.value = await obtenerEmpleadoNomina(props.id, props.contratoId)
  if (fila.value) lineas.value = await lineasDeEmpleados([fila.value.id])
}

onMounted(async () => {
  await empresa.cargar()
  await cargar()
  cargando.value = false
})

// --- Editar a mano un valor calculado (solo en borrador)
const { notificar } = useNotificacion()
const editable = computed(() => nomina.value?.estado === 'borrador' && useAuthStore().puede('nomina', 'editar'))
const editando = ref<NominaLinea | null>(null)
const dialogoEditar = ref(false)
const guardandoValor = ref(false)
const errorValor = ref('')
const hayEditados = computed(() => lineas.value.some((l) => l.valorCalculado != null))

function editar(l: NominaLinea) {
  editando.value = l
  errorValor.value = ''
  dialogoEditar.value = true
}

async function guardarValor(valor: number | null) {
  if (!editando.value) return
  guardandoValor.value = true
  errorValor.value = ''
  try {
    await editarValorNomina(editando.value.id, valor)
    await cargar()
    dialogoEditar.value = false
    notificar(valor === null ? 'Se volvió al valor calculado' : 'Valor cambiado; los totales se actualizaron')
  } catch (e) {
    errorValor.value = mensajeError(e)
  } finally {
    guardandoValor.value = false
  }
}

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
    <div class="d-flex flex-wrap align-center ga-2 no-imprimir">
      <v-btn-toggle
        v-if="quincenal"
        :model-value="recibo"
        mandatory
        color="primary"
        variant="outlined"
        density="comfortable"
        divided
        @update:model-value="cambiarRecibo"
      >
        <v-btn value="primera" class="text-none">1.ª quincena</v-btn>
        <v-btn value="segunda" class="text-none">2.ª quincena</v-btn>
      </v-btn-toggle>
      <v-spacer />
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
            <div class="text-body-small">{{ tituloRecibo }}{{ nomina.estado === 'borrador' ? ' · borrador' : '' }}</div>
            <div class="text-body-small">Fecha de pago: <strong>{{ formatearFecha(fechaDePago) }}</strong></div>
          </div>
        </div>
        <v-divider class="mb-3" />
        <div class="text-title-medium">{{ fila.nombre }}</div>
        <div class="text-body-medium text-medium-emphasis">{{ fila.documento }} · {{ fila.cargo }}</div>
        <div v-if="periodo" class="text-body-small text-medium-emphasis">Período: {{ formatearFecha(periodo.desde) }} a {{ formatearFecha(periodo.hasta) }}</div>
        <div v-if="recibo !== 'primera'" class="d-flex flex-wrap ga-1 mt-2">
          <v-chip v-for="d in dias" :key="d.etiqueta" size="small" variant="tonal">{{ d.etiqueta }}: {{ d.valor }}</v-chip>
        </div>
      </v-card-text>
    </v-card>

    <v-alert v-if="editable && recibo !== 'primera'" type="info" variant="tonal" density="compact" class="no-imprimir">
      Nómina en borrador: si es un caso excepcional, puedes cambiar un valor con el lápiz. Se guarda el valor calculado y el cambio queda en la actividad.
    </v-alert>
    <v-alert v-else-if="editable && hayEditados" type="warning" variant="tonal" density="compact" class="no-imprimir">
      Este empleado tiene valores editados a mano: se ven en la 2.ª quincena.
    </v-alert>

    <v-card v-if="recibo === 'primera'">
      <v-card-text>
        <div class="d-flex justify-space-between ga-2 py-1">
          <span>Salario (mitad del mes)</span>
          <span class="text-no-wrap">{{ formatearPesos(fila.pagoPrimeraQuincena - fila.auxilioPrimeraQuincena) }}</span>
        </div>
        <div v-if="fila.auxilioPrimeraQuincena" class="d-flex justify-space-between ga-2 py-1">
          <span>Auxilio de transporte (mitad del mes)</span>
          <span class="text-no-wrap">{{ formatearPesos(fila.auxilioPrimeraQuincena) }}</span>
        </div>
        <div class="text-body-small text-medium-emphasis mt-1">
          {{ fila.auxilioPrimeraQuincena ? '' : 'El auxilio de transporte se paga en la segunda quincena. ' }}Las novedades y las deducciones de salud y pensión del mes se liquidan en la segunda quincena.
        </div>
        <v-divider class="my-3" />
        <div class="d-flex justify-space-between text-title-large font-weight-bold">
          <span>Neto a pagar</span>
          <span>{{ formatearPesos(fila.pagoPrimeraQuincena) }}</span>
        </div>
        <div v-if="!fila.pagoPrimeraQuincena" class="text-body-small text-medium-emphasis mt-1">No tiene pago en la primera quincena: ingresó después del 15.</div>
      </v-card-text>
    </v-card>

    <v-card v-else>
      <v-card-item title="Devengado" />
      <v-card-text class="pt-0">
        <LineaValor
          v-for="l in de('devengo')"
          :key="l.id"
          :etiqueta="`${NOMBRES_CONCEPTO[l.concepto]}${etiquetaDias(l)}`"
          :valor="l.valor"
          :valor-calculado="l.valorCalculado"
          :editable="editable"
          :detalle="verDetalle ? `${l.explicacion}${l.pagador && l.pagador !== 'empleador' ? ` · ${NOMBRES_PAGADOR[l.pagador]}` : ''}` : null"
          @editar="editar(l)"
        />
        <v-divider class="my-2" />
        <div class="d-flex justify-space-between font-weight-medium"><span>Total devengado</span><span>{{ formatearPesos(total('devengo')) }}</span></div>
      </v-card-text>

      <v-card-item title="Deducciones" class="pt-0" />
      <v-card-text class="pt-0">
        <LineaValor
          v-for="l in de('deduccion')"
          :key="l.id"
          :etiqueta="`${NOMBRES_CONCEPTO[l.concepto]}${l.porcentaje ? ` (${l.porcentaje.toLocaleString('es-CO')} %)` : ''}`"
          :valor="l.valor"
          signo="− "
          :valor-calculado="l.valorCalculado"
          :editable="editable"
          :detalle="verDetalle ? l.explicacion : null"
          @editar="editar(l)"
        />
        <div v-if="!de('deduccion').length" class="text-medium-emphasis">Sin deducciones</div>
        <v-divider class="my-2" />
        <div class="d-flex justify-space-between font-weight-medium"><span>Total deducciones</span><span>− {{ formatearPesos(total('deduccion')) }}</span></div>
      </v-card-text>

      <v-divider />
      <v-card-text>
        <template v-if="recibo === 'segunda'">
          <div class="d-flex justify-space-between"><span>Neto del mes</span><span>{{ formatearPesos(fila.neto) }}</span></div>
          <div class="d-flex justify-space-between">
            <span>Menos primera quincena (pagada el {{ formatearFecha(fechaPago(nomina, 'primera')) }})</span>
            <span class="text-no-wrap">− {{ formatearPesos(fila.pagoPrimeraQuincena) }}</span>
          </div>
          <v-divider class="my-2" />
        </template>
        <div class="d-flex justify-space-between text-title-large font-weight-bold">
          <span>Neto a pagar</span>
          <span :class="{ 'text-error': segunda < 0 && recibo === 'segunda' }">{{ formatearPesos(recibo === 'segunda' ? segunda : fila.neto) }}</span>
        </div>
        <div v-if="recibo === 'segunda' && segunda < 0" class="text-body-small text-error mt-1">Lo pagado en la primera quincena supera el neto del mes.</div>
      </v-card-text>
    </v-card>

    <DialogoEditarValor
      v-if="editando"
      v-model="dialogoEditar"
      :concepto="NOMBRES_CONCEPTO[editando.concepto]"
      :valor="editando.valor"
      :valor-calculado="editando.valorCalculado"
      :guardando="guardandoValor"
      :error="errorValor"
      @guardar="guardarValor"
      @restaurar="guardarValor(null)"
    />

    <div class="firma mt-6 d-none d-print-flex">
      <div>
        <div class="linea" />
        <div class="text-body-small">Recibí conforme: {{ fila.nombre }} · {{ fila.documento }}</div>
      </div>
      <div>
        <div class="linea" />
        <div class="text-body-small">Por la empresa</div>
      </div>
    </div>

    <div v-if="recibo !== 'primera'" class="no-imprimir">
      <v-switch v-model="verDetalle" color="primary" inset label="Ver cómo se calculó cada valor" hide-details />
    </div>

    <v-card v-if="recibo !== 'primera'" class="no-imprimir">
      <v-card-item title="Para la empresa" subtitle="No se descuenta al empleado" />
      <v-card-text class="pt-0">
        <div class="text-title-small mb-1">Aportes</div>
        <LineaValor
          v-for="l in de('aporte_empleador')"
          :key="l.id"
          :etiqueta="NOMBRES_CONCEPTO[l.concepto]"
          :valor="l.valor"
          :valor-calculado="l.valorCalculado"
          :editable="editable"
          :detalle="verDetalle ? l.explicacion : null"
          @editar="editar(l)"
        />
        <div v-if="fila.exonerado" class="text-body-small text-medium-emphasis">Exonerado de salud de la empresa, ICBF y SENA (art. 114-1 E.T.).</div>
        <div class="text-title-small mt-3 mb-1">Provisiones del mes (informativo)</div>
        <LineaValor
          v-for="l in de('provision')"
          :key="l.id"
          :etiqueta="NOMBRES_CONCEPTO[l.concepto]"
          :valor="l.valor"
          :valor-calculado="l.valorCalculado"
          :editable="editable"
          :detalle="verDetalle ? l.explicacion : null"
          @editar="editar(l)"
        />
        <div v-if="fila.ibc" class="text-body-small text-medium-emphasis mt-3">
          IBC salud y pensión {{ formatearPesos(fila.ibc.saludPension) }} · ARL {{ formatearPesos(fila.ibc.arl) }} · parafiscales {{ formatearPesos(fila.ibc.parafiscales) }}
        </div>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.firma {
  gap: 48px;
}
.firma > div {
  flex: 1;
}
.linea {
  border-bottom: 1px solid currentColor;
  height: 48px;
  margin-bottom: 4px;
}
</style>
