<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { GRUPOS_LIQUIDACION, type GrupoLiquidacion } from '@/core/nomina-engine'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha, hoyIso } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { todosLosContratos } from '@/modules/contratacion/repository'
import { estadoContrato, type ContratoConSalarios } from '@/modules/contratacion/reglas'
import { listarEmpleados } from '@/modules/empleados/repository'
import type { Empleado } from '@/modules/empleados/schema'
import PagosRegistrados from '../components/PagosRegistrados.vue'
import ResumenLiquidacion from '../components/ResumenLiquidacion.vue'
import { DESCRIPCION_TIPO, NOMBRES_GRUPO, NOMBRES_TIPO } from '../etiquetas'
import { TIPOS_LIQUIDACION, type TipoLiquidacion } from '../schema'
import { guardarLiquidacion, INCLUIR_POR_TIPO, rangoSugerido, simularLiquidacion, type Simulacion } from '../servicio'

/** Puede llegar con el contrato, el tipo y el rango ya elegidos (p. ej. "Volver a liquidar"). */
const props = defineProps<{ contrato?: number; tipo?: TipoLiquidacion; desde?: string; hasta?: string; incluir?: string }>()
const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()
const puedeEditar = auth.puede('liquidaciones', 'editar')

const contratos = ref<ContratoConSalarios[]>([])
const empleados = ref<Empleado[]>([])
const contratoId = ref<number | null>(props.contrato ?? null)
const tipo = ref<TipoLiquidacion>(props.tipo ?? 'anual')
const anio = ref(Number((props.hasta ?? hoyIso()).slice(0, 4)))
const desde = ref(props.desde ?? '')
const hasta = ref(props.hasta ?? '')
const incluir = ref<GrupoLiquidacion[]>(props.incluir ? (props.incluir.split(',') as GrupoLiquidacion[]) : [...INCLUIR_POR_TIPO[tipo.value]])
const salarioDesde = ref<string | null>(null)
const simulacion = ref<Simulacion | null>(null)
const error = ref('')
const calculando = ref(false)
const guardando = ref(false)
const verDetalle = ref(false)
const confirmarOficial = ref(false)
const nota = ref('')
// Con datos de "Volver a liquidar" no se pisa el rango al cargar.
let respetarRango = !!(props.desde && props.hasta)

const contrato = computed(() => contratos.value.find((c) => c.id === contratoId.value) ?? null)
const opcionesContrato = computed(() =>
  [...contratos.value]
    .sort((a, b) => Number(!!a.fechaRetiro) - Number(!!b.fechaRetiro) || b.fechaIngreso.localeCompare(a.fechaIngreso))
    .map((c) => {
      const e = empleados.value.find((x) => x.id === c.empleadoId)
      const retiro = estadoContrato(c) === 'retirado' ? ` · retirado ${formatearFecha(c.fechaRetiro)}` : ''
      return { title: `${e?.nombres} ${e?.apellidos}`, subtitle: `${c.cargo} · desde ${formatearFecha(c.fechaIngreso)}${retiro}`, value: c.id }
    }),
)
const tipos = computed(() => TIPOS_LIQUIDACION.filter((t) => t !== 'final_retiro' || contrato.value?.fechaRetiro))
const conSalario = computed(() => incluir.value.some((g) => g === 'salario' || g === 'auxilio_transporte' || g === 'seguridad_social'))
const anios = computed(() => {
  if (!contrato.value) return [anio.value]
  const ini = Number(contrato.value.fechaIngreso.slice(0, 4))
  const fin = Number((contrato.value.fechaRetiro ?? hoyIso()).slice(0, 4))
  return Array.from({ length: fin - ini + 1 }, (_, i) => fin - i)
})

onMounted(async () => {
  ;[contratos.value, empleados.value] = await Promise.all([todosLosContratos(), listarEmpleados()])
  if (contratoId.value) await sugerirRango()
})

async function sugerirRango() {
  if (!contratoId.value || !contrato.value) return
  // El año elegido debe estar dentro del contrato (el watch de anio vuelve a llamar).
  if (tipo.value === 'anual' && !anios.value.includes(anio.value)) {
    anio.value = anios.value[0]!
    return
  }
  if (respetarRango) {
    respetarRango = false
    return calcular()
  }
  try {
    const r = await rangoSugerido(contratoId.value, tipo.value, anio.value)
    desde.value = r.desde
    hasta.value = r.hasta
    salarioDesde.value = null
  } catch (e) {
    error.value = mensajeError(e)
  }
  await calcular()
}

watch(contratoId, () => {
  if (tipo.value === 'final_retiro' && !contrato.value?.fechaRetiro) tipo.value = 'parcial'
  else sugerirRango()
})
watch(tipo, (t) => {
  incluir.value = [...INCLUIR_POR_TIPO[t]]
  sugerirRango()
})
watch(anio, sugerirRango)
watch([desde, hasta, incluir, salarioDesde], () => calcular(), { deep: true })

let turno = 0
async function calcular() {
  error.value = ''
  if (!contratoId.value || !desde.value || !hasta.value) {
    simulacion.value = null
    return
  }
  const mio = ++turno
  calculando.value = true
  try {
    const r = await simularLiquidacion(solicitud())
    if (mio !== turno) return
    simulacion.value = r
    if (conSalario.value && !salarioDesde.value) salarioDesde.value = r.salarioDesde
  } catch (e) {
    if (mio !== turno) return
    simulacion.value = null
    error.value = mensajeError(e)
  } finally {
    if (mio === turno) calculando.value = false
  }
}

function solicitud() {
  return {
    contratoId: contratoId.value!,
    tipo: tipo.value,
    desde: desde.value,
    hasta: hasta.value,
    incluir: [...incluir.value],
    salarioDesde: conSalario.value ? salarioDesde.value : null,
  }
}

async function guardar(estado: 'simulacion' | 'oficial') {
  error.value = ''
  guardando.value = true
  try {
    const id = await guardarLiquidacion(solicitud(), estado, { usuarioId: auth.usuario?.id ?? null, nota: nota.value })
    notificar(estado === 'oficial' ? 'Liquidación oficial guardada' : 'Simulación guardada')
    router.replace(`/liquidaciones/${id}`)
  } catch (e) {
    error.value = mensajeError(e)
    confirmarOficial.value = false
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="text-title-large">Nueva liquidación</div>

    <v-card>
      <v-card-text class="d-flex flex-column ga-3">
        <v-autocomplete
          v-model="contratoId"
          :items="opcionesContrato"
          label="Empleado"
          :item-props="(i: { subtitle: string }) => ({ subtitle: i.subtitle })"
          hide-details
        />
        <v-btn-toggle v-model="tipo" mandatory color="primary" variant="outlined" density="comfortable" class="flex-wrap" divided>
          <v-btn v-for="t in tipos" :key="t" :value="t" class="text-none">{{ NOMBRES_TIPO[t] }}</v-btn>
        </v-btn-toggle>
        <div class="text-body-small text-medium-emphasis mt-n1">{{ DESCRIPCION_TIPO[tipo] }}</div>
        <v-select v-if="tipo === 'anual'" v-model="anio" :items="anios" label="Año" hide-details />
        <v-row density="compact">
          <v-col cols="6"><v-text-field v-model="desde" label="Desde" type="date" hide-details /></v-col>
          <v-col cols="6"><v-text-field v-model="hasta" label="Hasta" type="date" hide-details /></v-col>
        </v-row>
        <div>
          <div class="text-body-medium mb-1">Conceptos a liquidar</div>
          <v-chip-group v-model="incluir" multiple column selected-class="text-primary">
            <v-chip v-for="g in GRUPOS_LIQUIDACION" :key="g" :value="g" filter variant="outlined">{{ NOMBRES_GRUPO[g] }}</v-chip>
          </v-chip-group>
        </div>
        <v-text-field
          v-if="conSalario"
          v-model="salarioDesde"
          label="Salario pendiente desde"
          type="date"
          hint="Por defecto, el día siguiente al último mes con nómina cerrada"
          persistent-hint
        />
      </v-card-text>
    </v-card>

    <v-alert v-if="error" type="error" variant="tonal" :text="error" />

    <template v-if="simulacion">
      <v-alert v-if="simulacion.reemplaza" type="info" variant="tonal" density="compact">
        Ya hay una liquidación oficial de {{ simulacion.reemplaza.anio }} (versión {{ simulacion.reemplaza.version }}). Si guardas esta como oficial, la reemplaza y
        se conserva como versión anterior. Este cálculo no descuenta lo que esa versión dio por pagado.
      </v-alert>
      <v-alert v-for="a in simulacion.resultado.avisos" :key="a" type="warning" variant="tonal" density="compact" :text="a" />

      <div class="position-relative">
        <v-progress-linear v-if="calculando" indeterminate color="primary" class="position-absolute" style="z-index: 1" />
        <ResumenLiquidacion
          :lineas="simulacion.resultado.lineas"
          :totales="simulacion.resultado.totales"
          :desde="simulacion.resultado.desde"
          :hasta="simulacion.resultado.hasta"
          :dias="simulacion.resultado.dias"
          :dias-vacaciones-pendientes="simulacion.resultado.diasVacacionesPendientes"
          :ver-detalle="verDetalle"
        />
      </div>
      <v-switch v-model="verDetalle" color="primary" inset label="Ver cómo se calculó cada valor" hide-details />

      <v-card v-if="puedeEditar">
        <v-card-text class="d-flex flex-column ga-3">
          <v-text-field v-model="nota" label="Nota (opcional)" hide-details />
          <div class="text-body-small text-medium-emphasis">¿Un caso excepcional? Guarda la simulación: ahí puedes cambiar a mano un valor y luego oficializarla.</div>
          <div class="d-flex flex-wrap ga-2">
            <v-btn variant="tonal" prepend-icon="mdi-content-save-outline" :loading="guardando" :disabled="calculando" @click="guardar('simulacion')">Guardar simulación</v-btn>
            <v-btn color="primary" variant="flat" prepend-icon="mdi-check-decagram-outline" :disabled="calculando || guardando" @click="confirmarOficial = true">Guardar como oficial</v-btn>
          </div>
        </v-card-text>
      </v-card>
    </template>

    <PagosRegistrados v-if="contratoId" :contrato-id="contratoId" :puede-editar="puedeEditar" @cambio="calcular" />

    <v-dialog v-model="confirmarOficial" max-width="460">
      <v-card title="¿Guardar como oficial?">
        <v-card-text>
          Las prestaciones liquidadas quedan registradas como pagadas y se descontarán en las siguientes liquidaciones del mismo período.
          <template v-if="simulacion?.reemplaza"> La versión {{ simulacion.reemplaza.version }} queda como reemplazada.</template>
          Una liquidación oficial no se borra: si hay un error, vuelve a liquidar y se crea una nueva versión.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmarOficial = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="guardando" @click="guardar('oficial')">Guardar como oficial</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
