<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import SelectorMes from '@/core/components/SelectorMes.vue'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha, hoyIso } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { nombreMes } from '../cierres'
import { listarNominas, totalesPorNomina, type TotalesNominaMes } from '../repository'
import type { Nomina } from '../schema'
import { fechasPagoSugeridas, generarNomina, type Quincena } from '../servicio'

const router = useRouter()
const { notificar } = useNotificacion()
const puedeEditar = useAuthStore().puede('nomina', 'editar')

const nominas = ref<Nomina[]>([])
const totales = ref<TotalesNominaMes[]>([])
const cargando = ref(true)
const dialogo = ref(false)
const mesNuevo = ref({ anio: 0, mes: 0 })
const historico = ref(false)
const pago = ref<Quincena>('primera')
const generando = ref(false)
const error = ref('')

onMounted(async () => {
  ;[nominas.value, totales.value] = await Promise.all([listarNominas(), totalesPorNomina()])
  cargando.value = false
})

const totalDe = (id: number) => totales.value.find((t) => t.nominaId === id)
const existente = computed(() => nominas.value.find((n) => n.anio === mesNuevo.value.anio && n.mes === mesNuevo.value.mes) ?? null)
const fechaPropuesta = computed(() => {
  const f = fechasPagoSugeridas(mesNuevo.value.anio, mesNuevo.value.mes)
  return formatearFecha(pago.value === 'primera' ? f.primera : f.segunda)
})

function abrirNueva() {
  // Sugiere el mes actual y la quincena según el día (hasta el 15, la primera).
  const hoy = hoyIso()
  mesNuevo.value = { anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) }
  pago.value = Number(hoy.slice(8, 10)) <= 15 ? 'primera' : 'segunda'
  historico.value = false
  error.value = ''
  dialogo.value = true
}

async function generar() {
  error.value = ''
  generando.value = true
  try {
    if (existente.value) return router.push(`/nomina/${existente.value.id}?pago=${pago.value}`)
    const id = await generarNomina(mesNuevo.value.anio, mesNuevo.value.mes, historico.value ? 'historico' : 'sistema')
    notificar('Borrador generado')
    router.push(`/nomina/${id}?pago=${pago.value}`)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    generando.value = false
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Nómina</div>
      <v-btn v-if="puedeEditar" color="primary" prepend-icon="mdi-plus" @click="abrirNueva">Nueva nómina</v-btn>
    </div>

    <v-skeleton-loader v-if="cargando" type="list-item-two-line@3" />
    <v-card v-else-if="!nominas.length" class="pa-6 text-center">
      <v-icon size="48" color="primary" class="mb-2">mdi-cash-multiple</v-icon>
      <div class="text-title-medium mb-1">Aún no hay nóminas</div>
      <div class="text-body-medium text-medium-emphasis">Genera el borrador de un mes, revísalo y ciérralo. Puedes empezar por meses pasados.</div>
    </v-card>
    <v-card v-else>
      <v-list lines="two">
        <template v-for="(n, i) in nominas" :key="n.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="`/nomina/${n.id}`">
            <template #prepend>
              <v-avatar :color="n.estado === 'cerrada' ? 'success' : 'warning'" variant="tonal" :icon="n.estado === 'cerrada' ? 'mdi-lock-outline' : 'mdi-pencil-outline'" />
            </template>
            <v-list-item-title class="font-weight-medium text-capitalize">{{ nombreMes(n.anio, n.mes) }}</v-list-item-title>
            <v-list-item-subtitle>
              {{ n.estado === 'cerrada' ? 'Cerrada' : 'Borrador' }}{{ n.origen === 'historico' ? ' · histórica' : '' }} ·
              {{ totalDe(n.id)?.empleados ?? 0 }} empleados
              <span v-if="totalDe(n.id)?.conError" class="text-error"> · {{ totalDe(n.id)?.conError }} por completar</span>
            </v-list-item-subtitle>
            <template #append>
              <div class="text-right">
                <div class="text-body-medium font-weight-medium">{{ formatearPesos(totalDe(n.id)?.neto ?? 0) }}</div>
                <div class="text-body-small text-medium-emphasis">neto a pagar</div>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>

    <v-dialog v-model="dialogo" max-width="440">
      <v-card title="Nueva nómina">
        <v-card-text class="d-flex flex-column ga-3">
          <SelectorMes v-model="mesNuevo" />
          <div>
            <div class="text-body-medium mb-1">¿Qué vas a pagar?</div>
            <v-btn-toggle v-model="pago" mandatory color="primary" variant="outlined" density="comfortable" divided class="w-100">
              <v-btn value="primera" class="text-none flex-grow-1">1.ª quincena</v-btn>
              <v-btn value="segunda" class="text-none flex-grow-1">2.ª quincena o mes</v-btn>
            </v-btn-toggle>
            <div class="text-body-small text-medium-emphasis mt-1">Fecha de pago propuesta: {{ fechaPropuesta }} (la puedes cambiar después).</div>
          </div>
          <v-alert v-if="existente" type="info" variant="tonal" density="compact" text="Ya existe la nómina de este mes: se abrirá para pagar la quincena elegida." />
          <v-switch
            v-if="!existente"
            v-model="historico"
            color="primary"
            inset
            label="Mes histórico (años anteriores)"
            hint="Solo la marca como cargada a mano; se revisa y cierra igual"
            persistent-hint
          />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialogo = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="generando" @click="generar">{{ existente ? 'Abrir' : 'Generar borrador' }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
