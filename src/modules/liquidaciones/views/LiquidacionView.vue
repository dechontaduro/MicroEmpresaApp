<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import DialogoEditarValor from '@/core/components/DialogoEditarValor.vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { useEmpresaStore } from '@/modules/parametros/store'
import ResumenLiquidacion, { type Linea } from '../components/ResumenLiquidacion.vue'
import { ESTADOS, NOMBRES_GRUPO, NOMBRES_TIPO, nombreConcepto } from '../etiquetas'
import { lineasDeLiquidacion, liquidacionesDeContrato, obtenerLiquidacion } from '../repository'
import type { Liquidacion, LiquidacionLinea } from '../schema'
import { editarValorLiquidacion, eliminarLiquidacion, oficializarSimulacion } from '../servicio'

const props = defineProps<{ id: number }>()
const router = useRouter()
const { notificar } = useNotificacion()
const puedeEditar = useAuthStore().puede('liquidaciones', 'editar')
const empresa = useEmpresaStore()

const liquidacion = ref<Liquidacion | null>(null)
const lineas = ref<LiquidacionLinea[]>([])
const versiones = ref<Liquidacion[]>([])
const cargando = ref(true)
const verDetalle = ref(false)
const confirmarBorrado = ref(false)

async function cargar() {
  liquidacion.value = await obtenerLiquidacion(props.id)
  if (liquidacion.value) lineas.value = await lineasDeLiquidacion(props.id)
}

onMounted(async () => {
  await empresa.cargar()
  liquidacion.value = await obtenerLiquidacion(props.id)
  if (liquidacion.value) {
    lineas.value = await lineasDeLiquidacion(props.id)
    const l = liquidacion.value
    versiones.value = (await liquidacionesDeContrato(l.contratoId)).filter((x) => x.anio === l.anio && x.version !== null && x.id !== l.id)
  }
  cargando.value = false
})

const volverALiquidar = computed(() => {
  const l = liquidacion.value
  if (!l) return ''
  const q = new URLSearchParams({ contrato: String(l.contratoId), tipo: l.tipo, desde: l.desde, hasta: l.hasta, incluir: l.incluir.join(',') })
  return `/liquidaciones/nueva?${q}`
})

function imprimir() {
  window.print()
}

// --- Simulaciones: editar valores a mano y oficializar
const esSimulacion = computed(() => liquidacion.value?.estado === 'simulacion')
const hayEditados = computed(() => lineas.value.some((l) => l.valorCalculado != null))
const editando = ref<LiquidacionLinea | null>(null)
const dialogoEditar = ref(false)
const guardandoValor = ref(false)
const errorValor = ref('')
const confirmarOficial = ref(false)
const oficializando = ref(false)

function editar(l: Linea) {
  editando.value = lineas.value.find((x) => x.id === l.id) ?? null
  errorValor.value = ''
  dialogoEditar.value = !!editando.value
}

async function guardarValor(valor: number | null) {
  if (!editando.value) return
  guardandoValor.value = true
  errorValor.value = ''
  try {
    await editarValorLiquidacion(editando.value.id, valor)
    await cargar()
    dialogoEditar.value = false
    notificar(valor === null ? 'Se volvió al valor calculado' : 'Valor cambiado; los totales se actualizaron')
  } catch (e) {
    errorValor.value = mensajeError(e)
  } finally {
    guardandoValor.value = false
  }
}

async function oficializar() {
  oficializando.value = true
  try {
    await oficializarSimulacion(props.id)
    await cargar()
    notificar('Liquidación guardada como oficial')
  } catch (e) {
    // Si los datos cambiaron, la simulación ya se recalculó: se muestra el nuevo cálculo.
    await cargar()
    notificar(mensajeError(e), 'error')
  } finally {
    oficializando.value = false
    confirmarOficial.value = false
  }
}

async function borrar() {
  try {
    await eliminarLiquidacion(props.id)
    notificar('Simulación borrada')
    router.replace('/liquidaciones')
  } catch (e) {
    confirmarBorrado.value = false
    notificar(mensajeError(e), 'error')
  }
}
</script>

<template>
  <v-skeleton-loader v-if="cargando" type="card, card" />
  <v-alert v-else-if="!liquidacion" type="warning" variant="tonal" text="La liquidación no existe.">
    <template #append><v-btn to="/liquidaciones">Volver</v-btn></template>
  </v-alert>

  <div v-else class="d-flex flex-column ga-4">
    <div class="d-flex flex-wrap justify-end ga-2 no-imprimir">
      <v-btn v-if="puedeEditar && liquidacion.estado === 'simulacion'" color="error" variant="text" @click="confirmarBorrado = true">Borrar</v-btn>
      <v-btn v-if="puedeEditar && esSimulacion" color="primary" variant="flat" prepend-icon="mdi-check-decagram-outline" @click="confirmarOficial = true">Oficializar</v-btn>
      <v-btn v-if="puedeEditar" variant="tonal" prepend-icon="mdi-refresh" :to="volverALiquidar">Volver a liquidar</v-btn>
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
            <div class="text-title-small">Liquidación {{ NOMBRES_TIPO[liquidacion.tipo].toLowerCase() }}</div>
            <v-chip size="small" :color="ESTADOS[liquidacion.estado].color" variant="tonal" :prepend-icon="ESTADOS[liquidacion.estado].icono">
              {{ ESTADOS[liquidacion.estado].texto }}{{ liquidacion.version ? ` · versión ${liquidacion.version}` : '' }}
            </v-chip>
          </div>
        </div>
        <v-divider class="mb-3" />
        <div class="text-title-medium">{{ liquidacion.nombre }}</div>
        <div class="text-body-medium text-medium-emphasis">{{ liquidacion.documento }} · {{ liquidacion.cargo }}</div>
        <div class="text-body-small text-medium-emphasis">
          Conceptos: {{ liquidacion.incluir.map((g) => NOMBRES_GRUPO[g]).join(', ') }}{{ liquidacion.salarioDesde ? ` · salario desde ${formatearFecha(liquidacion.salarioDesde)}` : '' }}
        </div>
        <div class="text-body-small text-medium-emphasis">Calculada el {{ new Date(liquidacion.creadaEn).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) }}</div>
        <div v-if="liquidacion.nota" class="text-body-small mt-1">{{ liquidacion.nota }}</div>
      </v-card-text>
    </v-card>

    <v-alert v-if="liquidacion.estado === 'reemplazada'" type="info" variant="tonal" density="compact" class="no-imprimir">
      Esta versión fue reemplazada{{ liquidacion.reemplazadaEn ? ` el ${new Date(liquidacion.reemplazadaEn).toLocaleDateString('es-CO')}` : '' }}. Se conserva como historial.
    </v-alert>
    <v-alert v-for="a in liquidacion.avisos" :key="a" type="warning" variant="tonal" density="compact" :text="a" class="no-imprimir" />
    <v-alert v-if="puedeEditar && esSimulacion" type="info" variant="tonal" density="compact" class="no-imprimir">
      Simulación: si es un caso excepcional, puedes cambiar un valor con el lápiz antes de oficializarla. Se guarda el valor calculado y el cambio queda en la actividad.
    </v-alert>
    <v-alert v-else-if="hayEditados" type="warning" variant="tonal" density="compact" class="no-imprimir" text="Esta liquidación tiene valores editados a mano." />

    <ResumenLiquidacion
      :lineas="lineas"
      :totales="liquidacion"
      :desde="liquidacion.desde"
      :hasta="liquidacion.hasta"
      :dias="liquidacion.dias"
      :dias-vacaciones-pendientes="liquidacion.diasVacacionesPendientes"
      :ver-detalle="verDetalle"
      :editable="puedeEditar && esSimulacion"
      @editar="editar"
    />

    <DialogoEditarValor
      v-if="editando"
      v-model="dialogoEditar"
      :concepto="nombreConcepto(editando.concepto)"
      :valor="editando.valor"
      :valor-calculado="editando.valorCalculado"
      :guardando="guardandoValor"
      :error="errorValor"
      @guardar="guardarValor"
      @restaurar="guardarValor(null)"
    />

    <v-dialog v-model="confirmarOficial" max-width="440">
      <v-card title="¿Oficializar esta liquidación?">
        <v-card-text>
          Queda como la liquidación oficial de {{ liquidacion.anio }}{{ hayEditados ? ', con los valores editados a mano' : '' }}, y las prestaciones liquidadas
          se registran como pagadas. Si ya había una oficial del mismo año, se conserva como versión reemplazada. Antes se recalcula: si algo cambió, verás el nuevo cálculo para revisarlo.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="oficializando" @click="confirmarOficial = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="oficializando" @click="oficializar">Oficializar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-switch v-model="verDetalle" color="primary" inset label="Ver cómo se calculó cada valor" hide-details class="no-imprimir" />

    <v-card v-if="versiones.length" class="no-imprimir">
      <v-card-item prepend-icon="mdi-history" :title="`Otras versiones de ${liquidacion.anio}`" />
      <v-list density="compact" class="pt-0">
        <v-list-item
          v-for="v in versiones"
          :key="v.id"
          :to="`/liquidaciones/${v.id}`"
          :title="`Versión ${v.version} · ${ESTADOS[v.estado].texto}`"
          :subtitle="`${formatearFecha(v.desde)} a ${formatearFecha(v.hasta)} · ${new Date(v.creadaEn).toLocaleDateString('es-CO')}`"
        />
      </v-list>
    </v-card>

    <v-dialog v-model="confirmarBorrado" max-width="400">
      <v-card title="¿Borrar esta simulación?" text="No afecta nada más.">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmarBorrado = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" @click="borrar">Borrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
