<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha, hoyIso } from '@/core/utils/fechas'
import { diasCalendario } from '@/core/nomina-engine/dias'
import { estadoContrato, type ContratoConSalarios } from '@/modules/contratacion/reglas'
import type { Empleado } from '@/modules/empleados/schema'
import { esIncapacidad, NOMBRES_NOVEDAD } from '../reglas'
import { TIPOS_NOVEDAD, type DatosNovedad, type Novedad } from '../schema'
import { crearNovedad, editarNovedad, eliminarNovedad } from '../servicio'

const abierto = defineModel<boolean>({ required: true })
const props = defineProps<{
  contratos: ContratoConSalarios[]
  empleados: Empleado[]
  /** Novedad a editar; sin ella se crea una nueva. */
  novedad?: Novedad | null
  /** Fecha inicial sugerida (p. ej. el mes que se está viendo). */
  fechaSugerida?: string
}>()
const emit = defineEmits<{ guardado: [fecha: string] }>()
const { notificar } = useNotificacion()

const tipos = TIPOS_NOVEDAD.map((t) => ({ title: NOMBRES_NOVEDAD[t], value: t }))
const datos = ref<DatosNovedad>(vacia())
const esProrroga = ref(false)
const error = ref('')
const guardando = ref(false)
const confirmarBorrado = ref(false)

/** Contratos para elegir: los vigentes primero. */
const opcionesContrato = computed(() =>
  [...props.contratos]
    .sort((a, b) => Number(!!a.fechaRetiro) - Number(!!b.fechaRetiro) || b.fechaIngreso.localeCompare(a.fechaIngreso))
    .map((c) => {
      const e = props.empleados.find((x) => x.id === c.empleadoId)
      const estado = estadoContrato(c) === 'retirado' ? ` · retirado ${formatearFecha(c.fechaRetiro)}` : ''
      return { title: `${e?.nombres} ${e?.apellidos}`, subtitle: `${c.cargo} · desde ${formatearFecha(c.fechaIngreso)}${estado}`, value: c.id }
    }),
)

const diasNovedad = computed(() => {
  const { fechaInicio, fechaFin } = datos.value
  if (!fechaInicio || !fechaFin || fechaFin < fechaInicio) return null
  return diasCalendario(fechaInicio, fechaFin)
})

function vacia(): DatosNovedad {
  const fecha = props.fechaSugerida ?? hoyIso()
  return { contratoId: 0, tipo: 'incapacidad_general', fechaInicio: fecha, fechaFin: fecha, diasPrevios: null, nota: null }
}

watch(abierto, (v) => {
  if (!v) return
  error.value = ''
  if (props.novedad) {
    const { contratoId, tipo, fechaInicio, fechaFin, diasPrevios, nota } = props.novedad
    datos.value = { contratoId, tipo, fechaInicio, fechaFin, diasPrevios, nota }
    esProrroga.value = !!diasPrevios
  } else {
    datos.value = vacia()
    esProrroga.value = false
  }
})

async function guardar() {
  error.value = ''
  guardando.value = true
  try {
    const d = { ...datos.value, diasPrevios: esProrroga.value ? Number(datos.value.diasPrevios ?? 0) : null }
    if (props.novedad) await editarNovedad(props.novedad.id, d)
    else await crearNovedad(d)
    notificar(props.novedad ? 'Novedad actualizada' : 'Novedad registrada')
    abierto.value = false
    emit('guardado', d.fechaInicio)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    guardando.value = false
  }
}

async function borrar() {
  try {
    await eliminarNovedad(props.novedad!.id)
    notificar('Novedad borrada')
    confirmarBorrado.value = false
    abierto.value = false
    emit('guardado', props.novedad!.fechaInicio)
  } catch (e) {
    confirmarBorrado.value = false
    error.value = mensajeError(e)
  }
}
</script>

<template>
  <v-dialog v-model="abierto" max-width="520" scrollable>
    <v-card :title="novedad ? 'Editar novedad' : 'Nueva novedad'">
      <v-card-text class="d-flex flex-column ga-2">
        <v-select
          :model-value="datos.contratoId || null"
          @update:model-value="(v: number) => (datos.contratoId = v)"
          :items="opcionesContrato"
          label="Empleado"
          :disabled="!!novedad"
          :item-props="(i: { subtitle: string }) => ({ subtitle: i.subtitle })"
        />
        <v-select v-model="datos.tipo" :items="tipos" label="Tipo de novedad" />
        <v-row density="compact">
          <v-col cols="6"><v-text-field v-model="datos.fechaInicio" label="Desde" type="date" /></v-col>
          <v-col cols="6"><v-text-field v-model="datos.fechaFin" label="Hasta (incluido)" type="date" /></v-col>
        </v-row>
        <div v-if="diasNovedad" class="text-body-small text-medium-emphasis mt-n2">{{ diasNovedad }} {{ diasNovedad === 1 ? 'día calendario' : 'días calendario' }}</div>
        <template v-if="esIncapacidad(datos.tipo)">
          <v-switch v-model="esProrroga" color="primary" inset label="Es prórroga de otra incapacidad" hide-details />
          <v-text-field
            v-if="esProrroga"
            v-model.number="datos.diasPrevios"
            label="Días que ya llevaba"
            type="number"
            min="0"
            hint="Define quién paga: los días 1 y 2 son de la empresa; desde el 91 se reconoce el 50 %"
            persistent-hint
          />
        </template>
        <v-text-field v-model="datos.nota" label="Nota o número de soporte (opcional)" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="novedad" color="error" variant="text" @click="confirmarBorrado = true">Borrar</v-btn>
        <v-spacer />
        <v-btn @click="abierto = false">Cancelar</v-btn>
        <v-btn color="primary" variant="flat" :loading="guardando" :disabled="!datos.contratoId" @click="guardar">Guardar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="confirmarBorrado" max-width="400">
    <v-card title="¿Borrar esta novedad?" text="Dejará de tenerse en cuenta en la nómina.">
      <v-card-actions>
        <v-spacer />
        <v-btn @click="confirmarBorrado = false">Cancelar</v-btn>
        <v-btn color="error" variant="flat" @click="borrar">Borrar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
