<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { mensajeError } from '@/core/utils/errores'
import { formatearFecha } from '@/core/utils/fechas'
import { useAuthStore } from '@/modules/auth/store'
import TarjetaContrato from '@/modules/contratacion/components/TarjetaContrato.vue'
import { contratosDeEmpleado } from '@/modules/contratacion/repository'
import { construirHistorial, estadoContrato, type ContratoConSalarios, type TipoEventoHistorial } from '@/modules/contratacion/reglas'
import { obtenerEmpleado } from '../repository'
import { NOMBRES_TIPO_DOCUMENTO, type Empleado } from '../schema'
import { eliminarEmpleado } from '../servicio'
import { nombreCompleto } from '../validaciones'

const props = defineProps<{ id: number }>()
const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()

const verContratos = auth.puede('contratacion', 'ver')
const editarContratos = auth.puede('contratacion', 'editar')
const editarEmpleado = auth.puede('empleados', 'editar')

const empleado = ref<Empleado | null>(null)
const contratos = ref<ContratoConSalarios[]>([])
const cargando = ref(true)
const pestana = ref(verContratos ? 'contratos' : 'datos')
const dialogoBorrar = ref(false)

async function cargar() {
  empleado.value = await obtenerEmpleado(props.id)
  contratos.value = verContratos ? await contratosDeEmpleado(props.id) : []
  cargando.value = false
}
onMounted(cargar)

/** Del más reciente al más antiguo, con su número en orden cronológico. */
const contratosOrdenados = computed(() => contratos.value.map((c, i) => ({ c, numero: i + 1 })).reverse())
const tieneAbierto = computed(() => contratos.value.some((c) => !c.fechaRetiro))
const estadoGeneral = computed(() => {
  if (!contratos.value.length) return { texto: 'Sin contrato', color: 'grey' }
  const estados = contratos.value.map((c) => estadoContrato(c))
  if (estados.includes('vigente')) return { texto: 'Activo', color: 'success' }
  if (estados.includes('futuro')) return { texto: 'Por ingresar', color: 'info' }
  return { texto: 'Retirado', color: 'grey' }
})
const historial = computed(() => construirHistorial(contratos.value))

const ICONOS: Record<TipoEventoHistorial, { icono: string; color: string }> = {
  ingreso: { icono: 'mdi-login', color: 'success' },
  reingreso: { icono: 'mdi-account-reactivate-outline', color: 'success' },
  salario: { icono: 'mdi-cash-plus', color: 'primary' },
  retiro: { icono: 'mdi-logout', color: 'error' },
  fin_pactado: { icono: 'mdi-calendar-clock', color: 'warning' },
}

const datosPersonales = computed(() => {
  const e = empleado.value
  if (!e) return []
  return [
    { etiqueta: 'Documento', valor: `${NOMBRES_TIPO_DOCUMENTO[e.tipoDocumento]} ${e.documento}` },
    { etiqueta: 'Nacimiento', valor: formatearFecha(e.fechaNacimiento) },
    { etiqueta: 'Teléfono', valor: e.telefono },
    { etiqueta: 'Correo', valor: e.correo },
    { etiqueta: 'Dirección', valor: e.direccion },
    { etiqueta: 'Cuenta', valor: e.numeroCuenta ? `${e.banco ?? ''} · ${e.tipoCuenta === 'corriente' ? 'Corriente' : 'Ahorros'} ${e.numeroCuenta}` : null },
    { etiqueta: 'Notas', valor: e.notas },
  ].filter((d) => d.valor)
})

async function borrar() {
  try {
    await eliminarEmpleado(props.id)
    notificar('Empleado borrado')
    router.replace('/empleados')
  } catch (e) {
    dialogoBorrar.value = false
    notificar(mensajeError(e), 'error')
  }
}
</script>

<template>
  <v-skeleton-loader v-if="cargando" type="card, card" />

  <v-alert v-else-if="!empleado" type="warning" variant="tonal" text="El empleado no existe.">
    <template #append><v-btn to="/empleados">Volver</v-btn></template>
  </v-alert>

  <div v-else class="d-flex flex-column ga-4">
    <v-card>
      <v-card-item>
        <template #prepend>
          <v-avatar color="primary" variant="tonal" size="48">{{ (empleado.nombres[0]! + empleado.apellidos[0]!).toUpperCase() }}</v-avatar>
        </template>
        <v-card-title class="text-wrap">{{ nombreCompleto(empleado) }}</v-card-title>
        <v-card-subtitle>{{ empleado.tipoDocumento }} {{ empleado.documento }}</v-card-subtitle>
        <template v-if="verContratos" #append>
          <v-chip size="small" :color="estadoGeneral.color" variant="tonal">{{ estadoGeneral.texto }}</v-chip>
        </template>
      </v-card-item>
    </v-card>

    <v-tabs v-model="pestana" color="primary" grow>
      <v-tab v-if="verContratos" value="contratos">Contratos</v-tab>
      <v-tab v-if="verContratos" value="historial">Historial</v-tab>
      <v-tab value="datos">Datos</v-tab>
    </v-tabs>

    <v-window v-model="pestana">
      <v-window-item value="contratos">
        <div class="d-flex flex-column ga-4">
          <div v-if="editarContratos" class="d-flex flex-wrap ga-2">
            <v-btn v-if="!tieneAbierto" color="primary" prepend-icon="mdi-account-reactivate-outline" :to="`/empleados/${id}/contratos/nuevo`">
              {{ contratos.length ? 'Reingreso' : 'Nuevo contrato' }}
            </v-btn>
            <v-btn variant="tonal" prepend-icon="mdi-history" :to="`/empleados/${id}/contratos/nuevo?anterior=1`">Cargar contrato anterior</v-btn>
          </div>
          <v-card v-if="!contratos.length" class="pa-6 text-center text-medium-emphasis">Este empleado no tiene contratos.</v-card>
          <TarjetaContrato
            v-for="{ c, numero } in contratosOrdenados"
            :key="c.id"
            :contrato="c"
            :numero="numero"
            :nombre="empleado.nombres"
            :puede-editar="editarContratos"
            @cambio="cargar"
          />
        </div>
      </v-window-item>

      <v-window-item value="historial">
        <v-card v-if="!historial.length" class="pa-6 text-center text-medium-emphasis">Sin movimientos.</v-card>
        <v-card v-else class="pa-4">
          <v-timeline side="end" align="start" density="compact" truncate-line="both">
            <v-timeline-item
              v-for="(e, i) in historial"
              :key="i"
              :dot-color="ICONOS[e.tipo].color"
              :icon="ICONOS[e.tipo].icono"
              size="small"
              fill-dot
            >
              <div class="text-body-small text-medium-emphasis">{{ formatearFecha(e.fecha) }}</div>
              <div class="text-body-large font-weight-medium">{{ e.titulo }}</div>
              <div class="text-body-medium">{{ e.detalle }}</div>
            </v-timeline-item>
          </v-timeline>
        </v-card>
      </v-window-item>

      <v-window-item value="datos">
        <v-card>
          <v-card-text class="detalles">
            <template v-for="d in datosPersonales" :key="d.etiqueta">
              <span class="text-medium-emphasis">{{ d.etiqueta }}</span>
              <span>{{ d.valor }}</span>
            </template>
          </v-card-text>
          <v-card-actions v-if="editarEmpleado" class="px-4 pb-4">
            <v-btn variant="tonal" prepend-icon="mdi-pencil-outline" :to="`/empleados/${id}/editar`">Editar datos</v-btn>
            <v-spacer />
            <v-btn v-if="!contratos.length" color="error" variant="text" prepend-icon="mdi-delete-outline" @click="dialogoBorrar = true">Borrar</v-btn>
          </v-card-actions>
        </v-card>
      </v-window-item>
    </v-window>

    <v-dialog v-model="dialogoBorrar" max-width="420">
      <v-card title="¿Borrar este empleado?" text="Se borrarán sus datos personales. Solo se permite si no tiene contratos.">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialogoBorrar = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" @click="borrar">Borrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.detalles {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
}
</style>
