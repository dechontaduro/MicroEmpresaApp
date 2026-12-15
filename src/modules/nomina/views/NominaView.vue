<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { useAuthStore } from '@/modules/auth/store'
import { nombreMes } from '../cierres'
import { SUBSISTEMAS_PILA } from '../etiquetas'
import { empleadosDeNomina, lineasDeEmpleados, obtenerNomina } from '../repository'
import type { Nomina, NominaEmpleado, NominaLinea } from '../schema'
import { cerrarNomina, eliminarNomina, reabrirNomina, recalcularNomina } from '../servicio'

const props = defineProps<{ id: number }>()
const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()
const puedeEditar = auth.puede('nomina', 'editar')

const nomina = ref<Nomina | null>(null)
const filas = ref<NominaEmpleado[]>([])
const lineas = ref<NominaLinea[]>([])
const cargando = ref(true)
const trabajando = ref(false)
const error = ref('')
const diasEditados = ref<Record<number, number | null>>({})
const confirmar = ref<null | 'cerrar' | 'reabrir' | 'eliminar'>(null)

async function cargar() {
  nomina.value = await obtenerNomina(props.id)
  filas.value = nomina.value ? await empleadosDeNomina(props.id) : []
  lineas.value = await lineasDeEmpleados(filas.value.map((f) => f.id))
  diasEditados.value = Object.fromEntries(filas.value.filter((f) => esPorDias(f)).map((f) => [f.contratoId, f.diasLaborados]))
  cargando.value = false
}
onMounted(cargar)

const borrador = computed(() => nomina.value?.estado === 'borrador')
const conError = computed(() => filas.value.filter((f) => f.error))
const suma = (campo: 'devengado' | 'deducciones' | 'neto' | 'aportesEmpleador' | 'provisiones') => filas.value.reduce((s, f) => s + f[campo], 0)
const totales = computed(() => [
  { etiqueta: 'Devengado', valor: suma('devengado') },
  { etiqueta: 'Deducciones', valor: -suma('deducciones') },
  { etiqueta: 'Neto a pagar', valor: suma('neto'), destacado: true },
  { etiqueta: 'Aportes de la empresa', valor: suma('aportesEmpleador') },
  { etiqueta: 'Provisiones (informativo)', valor: suma('provisiones') },
  { etiqueta: 'Costo total', valor: suma('devengado') + suma('aportesEmpleador') + suma('provisiones'), destacado: true },
])
const pila = computed(() => {
  const filasPila = SUBSISTEMAS_PILA.map((s) => ({
    titulo: s.titulo,
    valor: lineas.value.filter((l) => s.conceptos.includes(l.concepto)).reduce((t, l) => t + l.valor, 0),
  })).filter((s) => s.valor)
  return { filas: filasPila, total: filasPila.reduce((t, s) => t + s.valor, 0) }
})
const recobros = computed(() => {
  const eps = lineas.value.filter((l) => l.pagador === 'eps').reduce((t, l) => t + l.valor, 0)
  const arl = lineas.value.filter((l) => l.pagador === 'arl').reduce((t, l) => t + l.valor, 0)
  return { eps, arl }
})

/** Las filas con días digitados son de jornada por días. */
function esPorDias(f: NominaEmpleado) {
  return f.diasLaborados !== null || /días trabajados/.test(f.error ?? '')
}
const hayDiasPendientes = computed(() =>
  filas.value.some((f) => esPorDias(f) && diasEditados.value[f.contratoId] !== f.diasLaborados),
)

async function ejecutar(accion: () => Promise<unknown>, mensaje: string) {
  error.value = ''
  trabajando.value = true
  try {
    await accion()
    notificar(mensaje)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    trabajando.value = false
    confirmar.value = null
    await cargar()
  }
}

function recalcular() {
  const dias = Object.fromEntries(
    Object.entries(diasEditados.value).map(([k, v]) => [k, v === null || String(v) === '' ? null : Number(v)]),
  )
  return ejecutar(() => recalcularNomina(props.id, dias), 'Nómina recalculada')
}

async function confirmarAccion() {
  if (confirmar.value === 'cerrar') await ejecutar(() => cerrarNomina(props.id, auth.usuario?.id ?? null), 'Nómina cerrada')
  else if (confirmar.value === 'reabrir') await ejecutar(() => reabrirNomina(props.id), 'Nómina reabierta')
  else if (confirmar.value === 'eliminar') {
    try {
      await eliminarNomina(props.id)
      notificar('Borrador eliminado')
      router.replace('/nomina')
    } catch (e) {
      error.value = mensajeError(e)
      confirmar.value = null
    }
  }
}

const TEXTOS_CONFIRMAR = {
  cerrar: { titulo: '¿Cerrar la nómina?', texto: 'Se recalcula una última vez y queda guardada. Mientras esté cerrada no se podrán cambiar novedades, salarios ni contratos que afecten este mes.', boton: 'Cerrar nómina', color: 'primary' },
  reabrir: { titulo: '¿Reabrir la nómina?', texto: 'Volverá a borrador y se podrá recalcular. Queda registrado en la actividad.', boton: 'Reabrir', color: 'warning' },
  eliminar: { titulo: '¿Eliminar el borrador?', texto: 'Se borra el cálculo de este mes. Los empleados y novedades no cambian.', boton: 'Eliminar', color: 'error' },
} as const
</script>

<template>
  <v-skeleton-loader v-if="cargando" type="card, card" />
  <v-alert v-else-if="!nomina" type="warning" variant="tonal" text="La nómina no existe.">
    <template #append><v-btn to="/nomina">Volver</v-btn></template>
  </v-alert>

  <div v-else class="d-flex flex-column ga-4">
    <v-card>
      <v-card-item>
        <v-card-title class="text-wrap">Nómina de {{ nombreMes(nomina.anio, nomina.mes) }}</v-card-title>
        <v-card-subtitle>
          {{ borrador ? 'Borrador' : `Cerrada el ${new Date(nomina.fechaCierre!).toLocaleDateString('es-CO')}` }}{{ nomina.origen === 'historico' ? ' · histórica' : '' }}
          · calculada {{ new Date(nomina.calculadaEn).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) }}
        </v-card-subtitle>
        <template #append>
          <v-chip :color="borrador ? 'warning' : 'success'" variant="tonal" :prepend-icon="borrador ? 'mdi-pencil-outline' : 'mdi-lock-outline'">
            {{ borrador ? 'Borrador' : 'Cerrada' }}
          </v-chip>
        </template>
      </v-card-item>
      <v-card-actions v-if="puedeEditar" class="px-4 pb-4 flex-wrap ga-2 no-imprimir">
        <template v-if="borrador">
          <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="trabajando" @click="recalcular">Recalcular</v-btn>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-lock-outline" :disabled="trabajando || !!conError.length" @click="confirmar = 'cerrar'">Cerrar</v-btn>
          <v-spacer />
          <v-btn color="error" variant="text" @click="confirmar = 'eliminar'">Eliminar</v-btn>
        </template>
        <v-btn v-else variant="tonal" color="warning" prepend-icon="mdi-lock-open-outline" @click="confirmar = 'reabrir'">Reabrir</v-btn>
      </v-card-actions>
    </v-card>

    <v-alert v-if="error" type="error" variant="tonal" :text="error" />
    <v-alert v-if="borrador && conError.length" type="warning" variant="tonal">
      Hay {{ conError.length === 1 ? 'un empleado' : `${conError.length} empleados` }} con datos por completar. Corrígelos y recalcula antes de cerrar.
    </v-alert>

    <v-card>
      <v-card-item prepend-icon="mdi-sigma" title="Totales del mes" :subtitle="`${filas.length} empleados`" />
      <v-card-text class="pt-0">
        <div v-for="t in totales" :key="t.etiqueta" class="d-flex justify-space-between py-1" :class="{ 'font-weight-bold': t.destacado }">
          <span>{{ t.etiqueta }}</span>
          <span>{{ formatearPesos(t.valor) }}</span>
        </div>
        <div v-if="recobros.eps || recobros.arl" class="text-body-small text-medium-emphasis mt-2">
          Incluye incapacidades o licencias por recobrar: {{ recobros.eps ? `EPS ${formatearPesos(recobros.eps)}` : '' }}{{ recobros.eps && recobros.arl ? ' · ' : '' }}{{ recobros.arl ? `ARL ${formatearPesos(recobros.arl)}` : '' }}.
        </div>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-account-cash-outline" title="Empleados" />
      <v-list lines="two" class="pt-0">
        <template v-for="(f, i) in filas" :key="f.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="f.error ? undefined : `/nomina/${id}/empleado/${f.contratoId}`">
            <v-list-item-title class="font-weight-medium">{{ f.nombre }}</v-list-item-title>
            <v-list-item-subtitle>
              {{ f.cargo }}{{ f.periodicidadPago === 'quincenal' ? ' · quincenal' : '' }}{{ f.dias ? ` · ${f.dias.periodo} días` : '' }}
            </v-list-item-subtitle>
            <div v-if="f.error" class="text-body-small text-error mt-1">{{ f.error }}</div>
            <div v-else-if="f.avisos.length" class="text-body-small text-warning mt-1">{{ f.avisos.join(' ') }}</div>
            <div v-if="borrador && puedeEditar && esPorDias(f)" class="d-flex align-center ga-2 mt-2" @click.prevent.stop>
              <v-text-field
                v-model.number="diasEditados[f.contratoId]"
                label="Días trabajados"
                type="number"
                min="0"
                max="30"
                density="compact"
                hide-details
                style="max-width: 160px"
              />
            </div>
            <template #append>
              <div v-if="!f.error" class="text-right">
                <div class="text-body-medium font-weight-medium">{{ formatearPesos(f.neto) }}</div>
                <div class="text-body-small text-medium-emphasis">neto</div>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-list>
      <v-card-actions v-if="hayDiasPendientes" class="px-4 pb-4">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-refresh" :loading="trabajando" @click="recalcular">Guardar días y recalcular</v-btn>
      </v-card-actions>
    </v-card>

    <v-card v-if="pila.filas.length">
      <v-card-item prepend-icon="mdi-bank-transfer" title="Planilla de aportes (PILA)" subtitle="Lo que se paga por cada subsistema: parte del empleado más parte de la empresa" />
      <v-card-text class="pt-0">
        <div v-for="s in pila.filas" :key="s.titulo" class="d-flex justify-space-between py-1">
          <span>{{ s.titulo }}</span>
          <span>{{ formatearPesos(s.valor) }}</span>
        </div>
        <v-divider class="my-2" />
        <div class="d-flex justify-space-between font-weight-bold">
          <span>Total planilla</span>
          <span>{{ formatearPesos(pila.total) }}</span>
        </div>
      </v-card-text>
    </v-card>

    <v-dialog :model-value="!!confirmar" max-width="440" @update:model-value="confirmar = null">
      <v-card v-if="confirmar" :title="TEXTOS_CONFIRMAR[confirmar].titulo" :text="TEXTOS_CONFIRMAR[confirmar].texto">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmar = null">Cancelar</v-btn>
          <v-btn :color="TEXTOS_CONFIRMAR[confirmar].color" variant="flat" :loading="trabajando" @click="confirmarAccion">{{ TEXTOS_CONFIRMAR[confirmar].boton }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
