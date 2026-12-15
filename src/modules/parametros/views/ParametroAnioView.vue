<script setup lang="ts">
import { mensajeError } from '@/core/utils/errores'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { useAuthStore } from '@/modules/auth/store'
import { formatearPesos } from '@/core/utils/dinero'
import { eliminarParametros, guardarParametros, obtenerParametros, plantillaNuevoAnio } from '../repository'
import { CLASES_ARL, type DatosParametrosAnio } from '../schema'
import { useEmpresaStore } from '../store'
import { validarParametrosAnio } from '../validaciones'

const props = defineProps<{ anio?: number }>()

type Datos = DatosParametrosAnio

const router = useRouter()
const empresaStore = useEmpresaStore()
const { notificar } = useNotificacion()

const datos = ref<Datos | null>(null)
const noEncontrado = ref(false)
const guardando = ref(false)
const intentoGuardar = ref(false)
const dialogoEliminar = ref(false)
const esNuevo = computed(() => props.anio === undefined)
const puedeEditar = useAuthStore().puede('parametros', 'editar')

const validacion = computed(() =>
  datos.value ? validarParametrosAnio(normalizar(datos.value), empresaStore.empresa?.tipoPersona) : { errores: [], avisos: [] },
)

const camposPorcentaje: { campo: keyof Datos; etiqueta: string }[] = [
  { campo: 'saludEmpleado', etiqueta: 'Salud empleado' },
  { campo: 'saludEmpleador', etiqueta: 'Salud empleador' },
  { campo: 'pensionEmpleado', etiqueta: 'Pensión empleado' },
  { campo: 'pensionEmpleador', etiqueta: 'Pensión empleador' },
]
const camposParafiscales: { campo: keyof Datos; etiqueta: string }[] = [
  { campo: 'caja', etiqueta: 'Caja de compensación' },
  { campo: 'icbf', etiqueta: 'ICBF' },
  { campo: 'sena', etiqueta: 'SENA' },
]

onMounted(async () => {
  await empresaStore.cargar()
  if (esNuevo.value) {
    datos.value = await plantillaNuevoAnio(empresaStore.empresa?.tipoPersona)
    return
  }
  const existente = await obtenerParametros(props.anio!)
  if (!existente) {
    noEncontrado.value = true
    return
  }
  const { actualizadoEn: _, ...resto } = existente
  datos.value = resto
})

/** Los campos numéricos vacíos llegan como texto: se convierten a número. */
function num(v: unknown): number {
  return v === '' || v === null || v === undefined ? NaN : Number(v)
}

function normalizar(d: Datos): Datos {
  return {
    ...d,
    anio: num(d.anio),
    smmlv: num(d.smmlv),
    auxilioTransporte: num(d.auxilioTransporte),
    topeAuxilioSmmlv: num(d.topeAuxilioSmmlv),
    saludEmpleado: num(d.saludEmpleado),
    saludEmpleador: num(d.saludEmpleador),
    pensionEmpleado: num(d.pensionEmpleado),
    pensionEmpleador: num(d.pensionEmpleador),
    caja: num(d.caja),
    icbf: num(d.icbf),
    sena: num(d.sena),
    incapacidadGeneral: num(d.incapacidadGeneral),
    tarifasArl: Object.fromEntries(CLASES_ARL.map((c) => [c, num(d.tarifasArl[c])])) as Datos['tarifasArl'],
    fondoSolidaridad: d.fondoSolidaridad.map((t) => ({
      desdeSmmlv: num(t.desdeSmmlv),
      hastaSmmlv: t.hastaSmmlv === null || (t.hastaSmmlv as unknown) === '' ? null : num(t.hastaSmmlv),
      porcentaje: num(t.porcentaje),
    })),
    notas: d.notas?.trim() || null,
  }
}

function agregarTramo() {
  const tramos = datos.value!.fondoSolidaridad
  const ultimo = tramos.at(-1)
  const desde = ultimo ? (ultimo.hastaSmmlv ?? ultimo.desdeSmmlv + 1) : 4
  if (ultimo && ultimo.hastaSmmlv === null) ultimo.hastaSmmlv = desde
  tramos.push({ desdeSmmlv: desde, hastaSmmlv: null, porcentaje: 0 })
}

async function guardar() {
  intentoGuardar.value = true
  if (!datos.value || validacion.value.errores.length) return
  guardando.value = true
  try {
    const normalizados = normalizar(datos.value)
    if (esNuevo.value || normalizados.anio !== props.anio) {
      const existente = await obtenerParametros(normalizados.anio)
      if (existente) {
        notificar(`Ya existen parámetros para ${normalizados.anio}.`, 'error')
        return
      }
    }
    await guardarParametros(normalizados, props.anio)
    notificar(`Parámetros de ${normalizados.anio} guardados`)
    router.push('/parametros')
  } catch (e) {
    notificar(`No se pudo guardar: ${mensajeError(e)}`, 'error')
  } finally {
    guardando.value = false
  }
}

async function eliminar() {
  await eliminarParametros(props.anio!)
  dialogoEliminar.value = false
  notificar(`Parámetros de ${props.anio} eliminados`)
  router.push('/parametros')
}
</script>

<template>
  <v-alert v-if="noEncontrado" type="warning" variant="tonal" :text="`No hay parámetros para el año ${anio}.`">
    <template #append><v-btn to="/parametros">Volver</v-btn></template>
  </v-alert>

  <v-skeleton-loader v-else-if="!datos" type="article, article" />

  <v-form v-else class="d-flex flex-column ga-4" :disabled="!puedeEditar" @submit.prevent="guardar">
    <v-card>
      <v-card-item prepend-icon="mdi-cash" title="Valores base" />
      <v-card-text>
        <v-row density="compact">
          <v-col cols="12" sm="4">
            <v-text-field v-model.number="datos.anio" label="Año" type="number" inputmode="numeric" />
          </v-col>
          <v-col cols="12" sm="4">
            <v-text-field
              v-model.number="datos.smmlv"
              label="Salario mínimo (SMMLV)"
              type="number"
              inputmode="numeric"
              prefix="$"
              :hint="formatearPesos(num(datos.smmlv))"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" sm="4">
            <v-text-field
              v-model.number="datos.auxilioTransporte"
              label="Auxilio de transporte"
              type="number"
              inputmode="numeric"
              prefix="$"
              :hint="formatearPesos(num(datos.auxilioTransporte))"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field
              v-model.number="datos.topeAuxilioSmmlv"
              label="Tope para auxilio de transporte"
              type="number"
              inputmode="decimal"
              suffix="SMMLV"
              hint="Se paga a quien gane hasta este número de salarios mínimos"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field
              v-model.number="datos.incapacidadGeneral"
              label="Incapacidad general"
              type="number"
              inputmode="decimal"
              suffix="%"
              hint="Porcentaje del salario que se reconoce"
              persistent-hint
            />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-hospital-box-outline" title="Seguridad social" />
      <v-card-text>
        <v-row density="compact">
          <v-col v-for="c in camposPorcentaje" :key="c.campo" cols="6" sm="3">
            <v-text-field v-model.number="(datos as any)[c.campo]" :label="c.etiqueta" type="number" inputmode="decimal" suffix="%" />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-bank-outline" title="Parafiscales" />
      <v-card-text>
        <v-row density="compact">
          <v-col v-for="c in camposParafiscales" :key="c.campo" cols="4">
            <v-text-field v-model.number="(datos as any)[c.campo]" :label="c.etiqueta" type="number" inputmode="decimal" suffix="%" />
          </v-col>
        </v-row>
        <v-switch
          v-model="datos.aplicaExoneracion114"
          color="primary"
          inset
          hide-details
          label="Aplica la exoneración del art. 114-1 E.T."
        />
        <div class="text-body-small text-medium-emphasis">
          Si aplica, no se paga salud empleador, SENA ni ICBF por los empleados que ganen menos de 10 SMMLV.
        </div>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-shield-account-outline" title="ARL por clase de riesgo" />
      <v-card-text>
        <v-row density="compact">
          <v-col v-for="clase in CLASES_ARL" :key="clase" cols="4" sm="2">
            <v-text-field v-model.number="datos.tarifasArl[clase]" :label="`Clase ${clase}`" type="number" inputmode="decimal" suffix="%" />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-item prepend-icon="mdi-account-group-outline" title="Fondo de solidaridad">
        <v-card-subtitle>Rangos en número de salarios mínimos (SM)</v-card-subtitle>
      </v-card-item>
      <v-card-text>
        <v-row v-for="(tramo, i) in datos.fondoSolidaridad" :key="i" density="compact" align="center">
          <v-col cols="4">
            <v-text-field v-model.number="tramo.desdeSmmlv" label="Desde" type="number" inputmode="decimal" hide-details />
          </v-col>
          <v-col cols="4">
            <v-text-field
              v-model.number="tramo.hastaSmmlv"
              label="Hasta"
              type="number"
              inputmode="decimal"
              placeholder="∞"
              persistent-placeholder
              hide-details
            />
          </v-col>
          <v-col cols="3">
            <v-text-field v-model.number="tramo.porcentaje" label="%" type="number" inputmode="decimal" hide-details />
          </v-col>
          <v-col cols="1" class="text-center">
            <v-btn icon="mdi-delete-outline" variant="text" size="small" title="Quitar tramo" @click="datos.fondoSolidaridad.splice(i, 1)" />
          </v-col>
        </v-row>
        <div class="text-body-small text-medium-emphasis mt-2">Deja "Hasta" vacío en el último tramo para indicar que no tiene límite.</div>
        <v-btn class="mt-3" variant="tonal" prepend-icon="mdi-plus" size="small" @click="agregarTramo">Agregar tramo</v-btn>
      </v-card-text>
    </v-card>

    <v-card>
      <v-card-text>
        <v-textarea v-model="datos.notas" label="Notas" rows="2" auto-grow hide-details />
      </v-card-text>
    </v-card>

    <v-alert v-for="aviso in validacion.avisos" :key="aviso" type="warning" variant="tonal" density="compact" :text="aviso" />
    <v-alert v-if="intentoGuardar && validacion.errores.length" type="error" variant="tonal" title="Revisa los datos">
      <ul class="ml-4">
        <li v-for="error in validacion.errores" :key="error">{{ error }}</li>
      </ul>
    </v-alert>

    <div class="d-flex flex-wrap ga-2">
      <v-btn v-if="!esNuevo && puedeEditar" color="error" variant="text" prepend-icon="mdi-delete-outline" @click="dialogoEliminar = true">
        Eliminar
      </v-btn>
      <v-spacer />
      <v-btn to="/parametros">{{ puedeEditar ? 'Cancelar' : 'Volver' }}</v-btn>
      <v-btn v-if="puedeEditar" type="submit" color="primary" variant="flat" :loading="guardando">Guardar</v-btn>
    </div>

    <v-dialog v-model="dialogoEliminar" max-width="400">
      <v-card :title="`¿Eliminar los parámetros de ${anio}?`">
        <v-card-text>Esta acción no se puede deshacer. Más adelante no se permitirá si ya hay nóminas de ese año.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialogoEliminar = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" @click="eliminar">Eliminar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-form>
</template>
