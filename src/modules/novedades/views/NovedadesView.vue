<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import SelectorMes from '@/core/components/SelectorMes.vue'
import { primerDiaMes, ultimoDiaMes, diasCalendario } from '@/core/nomina-engine/dias'
import { formatearFecha, hoyIso } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { todosLosContratos } from '@/modules/contratacion/repository'
import type { ContratoConSalarios } from '@/modules/contratacion/reglas'
import { listarEmpleados } from '@/modules/empleados/repository'
import type { Empleado } from '@/modules/empleados/schema'
import NovedadDialog from '../components/NovedadDialog.vue'
import { listarNovedades, type NovedadConEmpleado } from '../repository'
import { ICONOS_NOVEDAD, NOMBRES_NOVEDAD } from '../reglas'

const puedeEditar = useAuthStore().puede('novedades', 'editar')
const hoy = hoyIso()
const mes = ref({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) })
const lista = ref<NovedadConEmpleado[]>([])
const contratos = ref<ContratoConSalarios[]>([])
const empleados = ref<Empleado[]>([])
const cargando = ref(true)
const dialogo = ref(false)
const seleccionada = ref<NovedadConEmpleado | null>(null)

const inicio = computed(() => primerDiaMes(mes.value.anio, mes.value.mes))
const fin = computed(() => ultimoDiaMes(mes.value.anio, mes.value.mes))

async function cargar() {
  cargando.value = true
  lista.value = await listarNovedades(inicio.value, fin.value)
  cargando.value = false
}

onMounted(async () => {
  ;[contratos.value, empleados.value] = await Promise.all([todosLosContratos(), listarEmpleados()])
  await cargar()
})
watch(mes, cargar)

/** Tras guardar, muestra el mes de la novedad (el watch recarga). */
function alGuardar(fecha: string) {
  const anio = Number(fecha.slice(0, 4))
  const m = Number(fecha.slice(5, 7))
  if (anio === mes.value.anio && m === mes.value.mes) cargar()
  else mes.value = { anio, mes: m }
}

function abrir(n: NovedadConEmpleado | null) {
  if (!puedeEditar) return
  seleccionada.value = n
  dialogo.value = true
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Novedades</div>
      <v-btn v-if="puedeEditar" color="primary" prepend-icon="mdi-plus" :disabled="!contratos.length" @click="abrir(null)">Nueva</v-btn>
    </div>
    <div class="text-body-medium text-medium-emphasis mt-n2">Incapacidades, licencias y vacaciones. Se tienen en cuenta al calcular la nómina del mes.</div>

    <v-card class="py-1"><SelectorMes v-model="mes" /></v-card>

    <v-skeleton-loader v-if="cargando" type="list-item-avatar-two-line@2" />
    <v-card v-else-if="!lista.length" class="pa-6 text-center text-medium-emphasis">No hay novedades en este mes.</v-card>
    <v-card v-else>
      <v-list lines="three">
        <template v-for="(n, i) in lista" :key="n.id">
          <v-divider v-if="i > 0" />
          <v-list-item :link="puedeEditar" @click="abrir(n)">
            <template #prepend>
              <v-avatar :color="ICONOS_NOVEDAD[n.tipo].color" variant="tonal" :icon="ICONOS_NOVEDAD[n.tipo].icono" />
            </template>
            <v-list-item-title class="font-weight-medium">{{ n.nombres }} {{ n.apellidos }}</v-list-item-title>
            <v-list-item-subtitle>
              {{ NOMBRES_NOVEDAD[n.tipo] }} · {{ formatearFecha(n.fechaInicio) }} a {{ formatearFecha(n.fechaFin) }}
              ({{ diasCalendario(n.fechaInicio, n.fechaFin) }} días){{ n.diasPrevios ? ` · prórroga, ya llevaba ${n.diasPrevios} días` : '' }}{{ n.nota ? ` · ${n.nota}` : '' }}
            </v-list-item-subtitle>
          </v-list-item>
        </template>
      </v-list>
    </v-card>

    <NovedadDialog v-model="dialogo" :novedad="seleccionada" :contratos="contratos" :empleados="empleados" :fecha-sugerida="hoy >= inicio && hoy <= fin ? hoy : inicio" @guardado="alGuardar" />
  </div>
</template>
