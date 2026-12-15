<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CampoPesos from '@/core/components/CampoPesos.vue'
import { CLASES_ARL } from '@/modules/parametros/schema'
import { NOMBRES_JORNADA, NOMBRES_MOTIVO_RETIRO, NOMBRES_TIPO_CONTRATO } from '../reglas'
import { JORNADAS, MOTIVOS_RETIRO, TIPOS_CONTRATO, type CondicionesContrato, type MotivoRetiro } from '../schema'
import { revisarSalario } from '../servicio'

export interface RetiroForm {
  activo: boolean
  fecha: string
  motivo: MotivoRetiro | null
}

const datos = defineModel<CondicionesContrato>({ required: true })
const salario = defineModel<number | null>('salario', { required: true })
const retiro = defineModel<RetiroForm>('retiro')
defineProps<{
  /** Muestra la opción "Este contrato ya terminó" (contratos de años anteriores). */
  permitirRetiro?: boolean
}>()

const opciones = <T extends string>(lista: readonly T[], nombres: Record<T, string>) => lista.map((v) => ({ title: nombres[v], value: v }))
const tiposContrato = opciones(TIPOS_CONTRATO, NOMBRES_TIPO_CONTRATO)
const jornadas = opciones(JORNADAS, NOMBRES_JORNADA)
const motivosRetiro = opciones(MOTIVOS_RETIRO, NOMBRES_MOTIVO_RETIRO)

const requerido = (v: unknown) => (v !== null && v !== undefined && String(v).trim() !== '') || 'Campo obligatorio'
const reglaFinPactada = (v: string | null) =>
  !v || v > datos.value.fechaIngreso || 'Debe ser posterior al ingreso'
const reglaDias = (v: unknown) => {
  const n = Number(v)
  return (Number.isInteger(n) && n >= 1 && n <= 6) || 'Entre 1 y 6 días'
}
const reglaSalario = (v: string) => !!v || 'Indica el salario'

const esPorDias = computed(() => datos.value.jornada === 'por_dias')
const avisos = ref<string[]>([])

// Avisos de salario mínimo con los parámetros del año de ingreso.
watch(
  () => [salario.value, datos.value.fechaIngreso, datos.value.jornada, datos.value.modalidadCotizacion, datos.value.diasSemana] as const,
  async ([valor, fecha]) => {
    avisos.value = valor ? await revisarSalario(valor, fecha, datos.value) : []
  },
  { immediate: true },
)

watch(
  () => datos.value.jornada,
  (j) => {
    if (j === 'completa') datos.value.modalidadCotizacion = 'mensual'
    if (j === 'por_dias' && !datos.value.diasSemana) datos.value.diasSemana = 3
  },
)
</script>

<template>
  <div class="d-flex flex-column ga-2">
    <v-row density="compact">
      <v-col cols="12" sm="6">
        <v-text-field v-model="datos.fechaIngreso" label="Fecha de ingreso" type="date" :rules="[requerido]" hint="Puede ser una fecha pasada" persistent-hint />
      </v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.cargo" label="Cargo" :rules="[requerido]" /></v-col>
      <v-col cols="12" sm="6"><v-select v-model="datos.tipoContrato" :items="tiposContrato" label="Tipo de contrato" /></v-col>
      <v-col v-if="datos.tipoContrato === 'fijo'" cols="12" sm="6">
        <v-text-field v-model="datos.fechaFinPactada" label="Terminación pactada" type="date" :rules="[requerido, reglaFinPactada]" />
      </v-col>
    </v-row>

    <div class="text-title-small mt-2">Jornada y pago</div>
    <v-row density="compact">
      <v-col cols="12" sm="6"><v-select v-model="datos.jornada" :items="jornadas" label="Jornada" /></v-col>
      <v-col v-if="esPorDias" cols="12" sm="6">
        <v-text-field v-model.number="datos.diasSemana" label="Días por semana" type="number" min="1" max="6" :rules="[reglaDias]" />
      </v-col>
      <v-col cols="12" sm="6">
        <CampoPesos
          v-model="salario"
          :label="esPorDias ? 'Salario por día' : 'Salario mensual'"
          :rules="[reglaSalario]"
          :hint="esPorDias ? 'Valor de cada día trabajado' : datos.jornada === 'medio_tiempo' ? 'Lo pactado por medio tiempo' : undefined"
        />
      </v-col>
      <v-col cols="12" sm="6">
        <v-select
          v-model="datos.periodicidadPago"
          :items="[
            { title: 'Mensual', value: 'mensual' },
            { title: 'Quincenal', value: 'quincenal' },
          ]"
          label="Se le paga"
        />
      </v-col>
    </v-row>
    <v-alert v-for="a in avisos" :key="a" type="warning" variant="tonal" density="compact" :text="a" />

    <div class="text-title-small mt-2">Seguridad social</div>
    <v-switch
      v-model="datos.aportaSalud"
      color="primary"
      inset
      label="Se le paga salud"
      :hint="datos.aportaSalud ? 'Cotiza salud por nómina' : 'Régimen subsidiado: no se liquida salud'"
      persistent-hint
    />
    <v-radio-group v-if="datos.jornada !== 'completa'" v-model="datos.modalidadCotizacion" color="primary" hide-details class="mt-2">
      <v-radio label="Cotiza por el mes completo" value="mensual" />
      <v-radio label="Cotiza por semanas (Decreto 2616 de 2013)" value="por_semanas" />
    </v-radio-group>
    <v-row density="compact" class="mt-2">
      <v-col cols="6" sm="4">
        <v-select v-model="datos.claseRiesgoArl" :items="CLASES_ARL" label="Riesgo ARL" />
      </v-col>
      <v-col cols="6" sm="4"><v-text-field v-model="datos.eps" label="EPS" /></v-col>
      <v-col cols="6" sm="4"><v-text-field v-model="datos.afp" label="Fondo de pensiones" /></v-col>
      <v-col cols="6" sm="6"><v-text-field v-model="datos.fondoCesantias" label="Fondo de cesantías" /></v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.caja" label="Caja de compensación" /></v-col>
    </v-row>
    <v-textarea v-model="datos.observaciones" label="Observaciones" rows="2" auto-grow />

    <template v-if="permitirRetiro && retiro">
      <v-switch
        v-model="retiro.activo"
        color="primary"
        inset
        label="Este contrato ya terminó"
        hint="Para cargar contratos de años anteriores"
        persistent-hint
      />
      <v-row v-if="retiro.activo" density="compact" class="mt-2">
        <v-col cols="12" sm="6"><v-text-field v-model="retiro.fecha" label="Fecha de retiro" type="date" :rules="[requerido]" /></v-col>
        <v-col cols="12" sm="6"><v-select v-model="retiro.motivo" :items="motivosRetiro" label="Motivo del retiro" :rules="[requerido]" /></v-col>
      </v-row>
    </template>
  </div>
</template>
