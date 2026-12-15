<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CampoPesos from '@/core/components/CampoPesos.vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha, hoyIso } from '@/core/utils/fechas'
import { NOMBRES_MOTIVO_SALARIO, salarioEnFecha, type ContratoConSalarios } from '../reglas'
import { ajustarSalario, revisarSalario, type DatosAjusteSalario } from '../servicio'

const abierto = defineModel<boolean>({ required: true })
const props = defineProps<{ contrato: ContratoConSalarios }>()
const emit = defineEmits<{ guardado: [] }>()
const { notificar } = useNotificacion()

const motivos = (['ajuste_anual', 'ascenso', 'otro'] as const).map((m) => ({ title: NOMBRES_MOTIVO_SALARIO[m], value: m }))

function nuevoAjuste() {
  const hoy = hoyIso()
  // Por defecto, el 1 de enero del año en curso si aún no tiene ajuste para ese año.
  const enero = `${hoy.slice(0, 4)}-01-01`
  const yaTieneEnero = props.contrato.salarios.some((s) => s.vigenteDesde >= enero)
  return {
    vigenteDesde: !yaTieneEnero && enero > props.contrato.fechaIngreso ? enero : hoy,
    valor: null as number | null,
    motivo: 'ajuste_anual' as DatosAjusteSalario['motivo'],
    nota: '',
  }
}

const datos = ref(nuevoAjuste())
const error = ref('')
const guardando = ref(false)
const avisos = ref<string[]>([])
const porDia = computed(() => props.contrato.jornada === 'por_dias')
const anterior = computed(() => salarioEnFecha(props.contrato.salarios, datos.value.vigenteDesde || hoyIso()))
const cambio = computed(() => {
  if (!anterior.value || !datos.value.valor) return ''
  const p = ((datos.value.valor - anterior.value.valor) / anterior.value.valor) * 100
  return `${p >= 0 ? '+' : ''}${p.toLocaleString('es-CO', { maximumFractionDigits: 2 })} % frente a ${formatearPesos(anterior.value.valor)}`
})

watch(abierto, (v) => {
  if (v) {
    datos.value = nuevoAjuste()
    error.value = ''
  }
})
watch(
  () => [datos.value.valor, datos.value.vigenteDesde] as const,
  async ([valor, fecha]) => {
    avisos.value = valor ? await revisarSalario(valor, fecha, props.contrato) : []
  },
)

async function guardar() {
  error.value = ''
  guardando.value = true
  try {
    await ajustarSalario(props.contrato.id, { ...datos.value, valor: datos.value.valor ?? 0 })
    notificar(`Salario actualizado desde el ${formatearFecha(datos.value.vigenteDesde)}`)
    abierto.value = false
    emit('guardado')
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <v-dialog v-model="abierto" max-width="480">
    <v-card title="Ajustar salario">
      <v-card-text class="d-flex flex-column ga-2">
        <v-text-field v-model="datos.vigenteDesde" label="Rige desde" type="date" hint="Desde esta fecha se liquida con el nuevo valor" persistent-hint />
        <CampoPesos v-model="datos.valor" :label="porDia ? 'Nuevo salario por día' : 'Nuevo salario mensual'" :hint="cambio || undefined" />
        <v-select v-model="datos.motivo" :items="motivos" label="Motivo" />
        <v-text-field v-model="datos.nota" label="Nota (opcional)" />
        <v-alert v-for="a in avisos" :key="a" type="warning" variant="tonal" density="compact" :text="a" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="abierto = false">Cancelar</v-btn>
        <v-btn color="primary" variant="flat" :loading="guardando" :disabled="!datos.valor || !datos.vigenteDesde" @click="guardar">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
