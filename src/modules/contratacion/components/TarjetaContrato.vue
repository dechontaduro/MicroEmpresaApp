<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore } from '@/modules/auth/store'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { describirDuracion, formatearFecha, hoyIso } from '@/core/utils/fechas'
import {
  estadoContrato,
  NOMBRES_JORNADA,
  NOMBRES_MOTIVO_RETIRO,
  NOMBRES_MOTIVO_SALARIO,
  NOMBRES_TIPO_CONTRATO,
  salarioEnFecha,
  type ContratoConSalarios,
} from '../reglas'
import { anularRetiro, eliminarAjusteSalario, eliminarContrato } from '../servicio'
import AjusteSalarioDialog from './AjusteSalarioDialog.vue'
import RetiroDialog from './RetiroDialog.vue'

const props = defineProps<{ contrato: ContratoConSalarios; nombre: string; puedeEditar: boolean; numero: number }>()
const emit = defineEmits<{ cambio: [] }>()
const puedeLiquidar = useAuthStore().puede('liquidaciones', 'editar')
const { notificar } = useNotificacion()

const dialogoSalario = ref(false)
const dialogoRetiro = ref(false)
const confirmar = ref<null | { titulo: string; texto: string; accion: () => Promise<void> }>(null)
const trabajando = ref(false)

const c = computed(() => props.contrato)
const estado = computed(() => estadoContrato(c.value))
const hoy = hoyIso()
const salarioActual = computed(() => salarioEnFecha(c.value.salarios, c.value.fechaRetiro && c.value.fechaRetiro < hoy ? c.value.fechaRetiro : hoy) ?? c.value.salarios[0])
const unidad = computed(() => (c.value.jornada === 'por_dias' ? ' / día' : ' / mes'))

const chip = computed(
  () =>
    ({
      vigente: { color: 'success', texto: 'Vigente' },
      retirado: { color: 'grey', texto: 'Retirado' },
      futuro: { color: 'info', texto: 'Inicia ' + formatearFecha(c.value.fechaIngreso) },
    })[estado.value],
)

const periodo = computed(() => {
  const fin = c.value.fechaRetiro ?? hoy
  const texto = `${formatearFecha(c.value.fechaIngreso)} – ${c.value.fechaRetiro ? formatearFecha(c.value.fechaRetiro) : 'hoy'}`
  return estado.value === 'futuro' ? formatearFecha(c.value.fechaIngreso) : `${texto} · ${describirDuracion(c.value.fechaIngreso, fin)}`
})

const detalles = computed(() => {
  const d: { etiqueta: string; valor: string }[] = [
    { etiqueta: 'Tipo', valor: NOMBRES_TIPO_CONTRATO[c.value.tipoContrato] + (c.value.fechaFinPactada ? ` hasta ${formatearFecha(c.value.fechaFinPactada)}` : '') },
    { etiqueta: 'Jornada', valor: NOMBRES_JORNADA[c.value.jornada] + (c.value.diasSemana ? ` (${c.value.diasSemana} días/semana)` : '') },
    { etiqueta: 'Pago', valor: c.value.periodicidadPago === 'quincenal' ? 'Quincenal' : 'Mensual' },
    { etiqueta: 'Salud', valor: c.value.aportaSalud ? `Cotiza${c.value.eps ? ` · ${c.value.eps}` : ''}` : 'Régimen subsidiado (no cotiza)' },
    { etiqueta: 'Cotización', valor: c.value.modalidadCotizacion === 'por_semanas' ? 'Por semanas' : 'Mes completo' },
    { etiqueta: 'ARL', valor: `Riesgo ${c.value.claseRiesgoArl}` },
  ]
  if (c.value.afp) d.push({ etiqueta: 'Pensión', valor: c.value.afp })
  if (c.value.fondoCesantias) d.push({ etiqueta: 'Cesantías', valor: c.value.fondoCesantias })
  if (c.value.caja) d.push({ etiqueta: 'Caja', valor: c.value.caja })
  if (c.value.motivoRetiro) d.push({ etiqueta: 'Motivo retiro', valor: NOMBRES_MOTIVO_RETIRO[c.value.motivoRetiro] })
  if (c.value.observaciones) d.push({ etiqueta: 'Observaciones', valor: c.value.observaciones })
  return d
})

function pedirAnularRetiro() {
  confirmar.value = {
    titulo: '¿Anular el retiro?',
    texto: `El contrato volverá a quedar vigente, sin fecha de retiro. Úsalo solo si el retiro se registró por error.`,
    accion: async () => {
      await anularRetiro(c.value.id)
      notificar('Retiro anulado')
    },
  }
}

function pedirBorrarSalario(id: number, vigenteDesde: string) {
  confirmar.value = {
    titulo: '¿Borrar este ajuste de salario?',
    texto: `Se borrará el salario que rige desde el ${formatearFecha(vigenteDesde)}. Desde esa fecha volverá a regir el anterior.`,
    accion: async () => {
      await eliminarAjusteSalario(id, c.value.id)
      notificar('Ajuste de salario borrado')
    },
  }
}

function pedirBorrarContrato() {
  confirmar.value = {
    titulo: '¿Borrar este contrato?',
    texto: 'Se borrará el contrato con todos sus salarios. Úsalo solo si se creó por error; para terminar un contrato registra el retiro.',
    accion: async () => {
      await eliminarContrato(c.value.id)
      notificar('Contrato borrado')
    },
  }
}

async function ejecutarConfirmacion() {
  if (!confirmar.value) return
  trabajando.value = true
  try {
    await confirmar.value.accion()
    confirmar.value = null
    emit('cambio')
  } catch (e) {
    notificar(mensajeError(e), 'error')
  } finally {
    trabajando.value = false
  }
}
</script>

<template>
  <v-card>
    <v-card-item>
      <template #prepend>
        <v-avatar :color="estado === 'vigente' ? 'primary' : 'grey'" variant="tonal" icon="mdi-file-sign" />
      </template>
      <v-card-title class="d-flex align-center flex-wrap ga-2 text-wrap">
        <span>{{ c.cargo }}</span>
        <v-chip size="x-small" :color="chip.color" variant="tonal">{{ chip.texto }}</v-chip>
      </v-card-title>
      <v-card-subtitle class="text-wrap">Contrato {{ numero }} · {{ periodo }}</v-card-subtitle>
      <template v-if="puedeEditar" #append>
        <v-menu>
          <template #activator="{ props: p }">
            <v-btn v-bind="p" icon="mdi-dots-vertical" variant="text" title="Más opciones" />
          </template>
          <v-list density="compact">
            <v-list-item prepend-icon="mdi-pencil-outline" title="Editar contrato" :to="`/contratos/${c.id}/editar`" />
            <v-list-item v-if="c.fechaRetiro" prepend-icon="mdi-undo" title="Anular retiro" @click="pedirAnularRetiro" />
            <v-list-item prepend-icon="mdi-delete-outline" title="Borrar contrato" base-color="error" @click="pedirBorrarContrato" />
          </v-list>
        </v-menu>
      </template>
    </v-card-item>

    <v-card-text class="pt-0">
      <div class="d-flex align-baseline ga-2 mb-3">
        <span class="text-headline-small font-weight-medium">{{ formatearPesos(salarioActual?.valor) }}</span>
        <span class="text-medium-emphasis">{{ unidad }}{{ estado === 'retirado' ? ' (al retiro)' : '' }}</span>
      </div>

      <div class="detalles">
        <template v-for="d in detalles" :key="d.etiqueta">
          <span class="text-medium-emphasis">{{ d.etiqueta }}</span>
          <span>{{ d.valor }}</span>
        </template>
      </div>

      <div class="text-title-small mt-4 mb-1">Salarios</div>
      <v-list density="compact" class="py-0 bg-transparent">
        <v-list-item v-for="(s, i) in [...c.salarios].reverse()" :key="s.id" class="px-0">
          <v-list-item-title>{{ formatearPesos(s.valor) }}{{ unidad }}</v-list-item-title>
          <v-list-item-subtitle>
            Desde {{ formatearFecha(s.vigenteDesde) }} · {{ NOMBRES_MOTIVO_SALARIO[s.motivo] }}{{ s.nota ? ` · ${s.nota}` : '' }}
          </v-list-item-subtitle>
          <template v-if="puedeEditar && i < c.salarios.length - 1" #append>
            <v-btn icon="mdi-delete-outline" size="small" variant="text" title="Borrar ajuste" @click="pedirBorrarSalario(s.id, s.vigenteDesde)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card-text>

    <v-card-actions v-if="(puedeEditar && !c.fechaRetiro) || puedeLiquidar" class="px-4 pb-4 flex-wrap ga-2">
      <template v-if="puedeEditar && !c.fechaRetiro">
        <v-btn variant="tonal" color="primary" prepend-icon="mdi-cash-plus" @click="dialogoSalario = true">Ajustar salario</v-btn>
        <v-btn variant="tonal" color="error" prepend-icon="mdi-account-arrow-right-outline" @click="dialogoRetiro = true">Registrar retiro</v-btn>
      </template>
      <v-btn
        v-if="puedeLiquidar"
        :variant="c.fechaRetiro ? 'flat' : 'tonal'"
        :color="c.fechaRetiro ? 'primary' : undefined"
        prepend-icon="mdi-calculator-variant-outline"
        :to="`/liquidaciones/nueva?contrato=${c.id}&tipo=${c.fechaRetiro ? 'final_retiro' : 'parcial'}`"
      >
        {{ c.fechaRetiro ? 'Liquidación final' : 'Liquidar' }}
      </v-btn>
    </v-card-actions>

    <AjusteSalarioDialog v-model="dialogoSalario" :contrato="c" @guardado="emit('cambio')" />
    <RetiroDialog v-model="dialogoRetiro" :contrato="c" :nombre="nombre" @guardado="emit('cambio')" />

    <v-dialog :model-value="!!confirmar" max-width="420" @update:model-value="confirmar = null">
      <v-card v-if="confirmar" :title="confirmar.titulo" :text="confirmar.texto">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmar = null">Cancelar</v-btn>
          <v-btn color="error" variant="flat" :loading="trabajando" @click="ejecutarConfirmacion">Confirmar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<style scoped>
.detalles {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 16px;
}
</style>
