<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatearPesos } from '@/core/utils/dinero'
import { formatearFecha } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import { todosLosContratos } from '@/modules/contratacion/repository'
import { listarEmpleados } from '../repository'
import { resumirEmpleados, type ResumenEmpleado } from '../resumen'
import { nombreCompleto } from '../validaciones'

const auth = useAuthStore()
const verContratos = auth.puede('contratacion', 'ver')
const puedeIncorporar = auth.puede('empleados', 'editar') && auth.puede('contratacion', 'editar')

const lista = ref<ResumenEmpleado[]>([])
const cargando = ref(true)
const filtro = ref<'activos' | 'retirados' | 'todos'>('activos')
const busqueda = ref('')

onMounted(async () => {
  const [empleados, contratos] = await Promise.all([listarEmpleados(), verContratos ? todosLosContratos() : Promise.resolve([])])
  lista.value = resumirEmpleados(empleados, contratos)
  cargando.value = false
})

const conteo = computed(() => ({
  activos: lista.value.filter((r) => r.estado === 'vigente' || r.estado === 'futuro').length,
  retirados: lista.value.filter((r) => r.estado === 'retirado' || r.estado === 'sin_contrato').length,
  todos: lista.value.length,
}))

const visibles = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()
  return lista.value.filter((r) => {
    if (verContratos && filtro.value === 'activos' && !(r.estado === 'vigente' || r.estado === 'futuro')) return false
    if (verContratos && filtro.value === 'retirados' && !(r.estado === 'retirado' || r.estado === 'sin_contrato')) return false
    if (!texto) return true
    return `${nombreCompleto(r.empleado)} ${r.empleado.documento} ${r.contrato?.cargo ?? ''}`.toLowerCase().includes(texto)
  })
})

function iniciales(r: ResumenEmpleado) {
  return (r.empleado.nombres[0]! + r.empleado.apellidos[0]!).toUpperCase()
}

function subtitulo(r: ResumenEmpleado) {
  if (!r.contrato) return 'Sin contrato'
  if (r.estado === 'retirado') return `${r.contrato.cargo} · Retirado el ${formatearFecha(r.contrato.fechaRetiro)}`
  if (r.estado === 'futuro') return `${r.contrato.cargo} · Ingresa el ${formatearFecha(r.contrato.fechaIngreso)}`
  return `${r.contrato.cargo} · Desde ${formatearFecha(r.contrato.fechaIngreso)}`
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Empleados</div>
      <v-btn v-if="puedeIncorporar" color="primary" prepend-icon="mdi-account-plus-outline" to="/empleados/nuevo">Incorporar</v-btn>
    </div>

    <v-text-field v-model="busqueda" placeholder="Buscar por nombre, documento o cargo" prepend-inner-icon="mdi-magnify" clearable hide-details density="compact" />
    <v-chip-group v-if="verContratos" v-model="filtro" mandatory selected-class="text-primary" class="py-0">
      <v-chip value="activos" variant="outlined" filter>Activos ({{ conteo.activos }})</v-chip>
      <v-chip value="retirados" variant="outlined" filter>Retirados ({{ conteo.retirados }})</v-chip>
      <v-chip value="todos" variant="outlined" filter>Todos ({{ conteo.todos }})</v-chip>
    </v-chip-group>

    <v-skeleton-loader v-if="cargando" type="list-item-avatar-two-line@3" />

    <v-card v-else-if="!lista.length" class="text-center pa-6">
      <v-icon size="48" color="primary" class="mb-2">mdi-account-group-outline</v-icon>
      <div class="text-title-medium mb-1">Aún no hay empleados</div>
      <div class="text-body-medium text-medium-emphasis mb-4">Incorpora el primero con sus datos, su contrato y su salario. Puedes usar fechas pasadas.</div>
      <v-btn v-if="puedeIncorporar" color="primary" to="/empleados/nuevo">Incorporar empleado</v-btn>
    </v-card>

    <div v-else-if="!visibles.length" class="text-center text-medium-emphasis pa-6">No hay empleados que coincidan.</div>

    <v-card v-else>
      <v-list lines="two">
        <template v-for="(r, i) in visibles" :key="r.empleado.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="`/empleados/${r.empleado.id}`">
            <template #prepend>
              <v-avatar :color="r.estado === 'vigente' ? 'primary' : r.estado === 'futuro' ? 'info' : 'grey'" variant="tonal">{{ iniciales(r) }}</v-avatar>
            </template>
            <v-list-item-title class="font-weight-medium">{{ nombreCompleto(r.empleado) }}</v-list-item-title>
            <v-list-item-subtitle>{{ verContratos ? subtitulo(r) : `${r.empleado.tipoDocumento} ${r.empleado.documento}` }}</v-list-item-subtitle>
            <template #append>
              <div class="d-flex align-center ga-2">
                <div v-if="verContratos && r.salario" class="text-right d-none d-sm-block">
                  <div class="text-body-medium">{{ formatearPesos(r.salario) }}</div>
                  <div class="text-body-small text-medium-emphasis">{{ r.contrato?.jornada === 'por_dias' ? 'por día' : 'mensual' }}</div>
                </div>
                <v-icon>mdi-chevron-right</v-icon>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
  </div>
</template>
