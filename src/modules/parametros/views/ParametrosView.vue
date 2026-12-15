<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { useAuthStore } from '@/modules/auth/store'
import { formatearPesos } from '@/core/utils/dinero'
import { listarParametros, precargarAniosOficiales } from '../repository'
import type { ParametrosAnio } from '../schema'
import { useEmpresaStore } from '../store'
import { VALORES_OFICIALES } from '../valores-oficiales'

const empresaStore = useEmpresaStore()
const { notificar } = useNotificacion()
const puedeEditar = useAuthStore().puede('parametros', 'editar')

const parametros = ref<ParametrosAnio[]>([])
const cargando = ref(true)
const dialogoPrecarga = ref(false)
const aniosElegidos = ref<number[]>([])

const aniosDisponibles = computed(() => {
  const existentes = new Set(parametros.value.map((p) => p.anio))
  return VALORES_OFICIALES.filter((v) => !existentes.has(v.anio))
})

async function cargar() {
  cargando.value = true
  parametros.value = await listarParametros()
  cargando.value = false
}

onMounted(async () => {
  await Promise.all([empresaStore.cargar(), cargar()])
})

function abrirPrecarga() {
  aniosElegidos.value = aniosDisponibles.value.map((v) => v.anio)
  dialogoPrecarga.value = true
}

async function precargar() {
  const agregados = await precargarAniosOficiales(aniosElegidos.value, empresaStore.empresa?.tipoPersona)
  dialogoPrecarga.value = false
  await cargar()
  notificar(`Se agregaron ${agregados} año(s). Revisa los valores de cada uno.`)
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <v-card to="/parametros/empresa">
      <v-card-item prepend-icon="mdi-domain" append-icon="mdi-chevron-right">
        <v-card-title>Datos de la empresa</v-card-title>
        <v-card-subtitle v-if="empresaStore.empresa">
          {{ empresaStore.empresa.nombre }} ·
          {{ empresaStore.empresa.tipoPersona === 'juridica' ? 'Persona jurídica' : 'Persona natural' }}
        </v-card-subtitle>
        <v-card-subtitle v-else>Sin configurar</v-card-subtitle>
      </v-card-item>
    </v-card>

    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Parámetros legales por año</div>
      <v-btn v-if="puedeEditar && aniosDisponibles.length" variant="tonal" prepend-icon="mdi-history" @click="abrirPrecarga">
        Precargar años
      </v-btn>
      <v-btn v-if="puedeEditar" color="primary" prepend-icon="mdi-plus" to="/parametros/anios/nuevo">Nuevo año</v-btn>
    </div>

    <v-skeleton-loader v-if="cargando" type="list-item-two-line@3" />

    <v-card v-else-if="!parametros.length" variant="tonal" class="pa-6 text-center">
      <v-icon size="48" color="primary" class="mb-2">mdi-calendar-blank-outline</v-icon>
      <div class="text-body-large mb-1">Todavía no hay años registrados.</div>
      <div class="text-medium-emphasis">Registra el año actual y, si vas a cargar datos anteriores, precarga esos años.</div>
    </v-card>

    <v-row v-else density="compact">
      <v-col v-for="p in parametros" :key="p.anio" cols="12" sm="6" md="4">
        <v-card :to="`/parametros/anios/${p.anio}`" height="100%">
          <v-card-item>
            <v-card-title class="text-headline-small font-weight-bold">{{ p.anio }}</v-card-title>
          </v-card-item>
          <v-card-text>
            <div class="d-flex justify-space-between">
              <span class="text-medium-emphasis">SMMLV</span>
              <strong>{{ formatearPesos(p.smmlv) }}</strong>
            </div>
            <div class="d-flex justify-space-between">
              <span class="text-medium-emphasis">Aux. transporte</span>
              <strong>{{ formatearPesos(p.auxilioTransporte) }}</strong>
            </div>
            <v-chip class="mt-3" size="small" :color="p.aplicaExoneracion114 ? 'success' : 'default'" variant="tonal">
              {{ p.aplicaExoneracion114 ? 'Con exoneración 114-1' : 'Sin exoneración' }}
            </v-chip>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="dialogoPrecarga" max-width="440">
      <v-card title="Precargar años anteriores">
        <v-card-text>
          <p class="mb-3 text-medium-emphasis">
            Se crean con el salario mínimo y el auxilio de transporte oficiales y los porcentajes de ley. Podrás editarlos después.
          </p>
          <v-checkbox
            v-for="v in aniosDisponibles"
            :key="v.anio"
            v-model="aniosElegidos"
            :value="v.anio"
            :label="`${v.anio} — SMMLV ${formatearPesos(v.smmlv)}`"
            density="compact"
            hide-details
            color="primary"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialogoPrecarga = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!aniosElegidos.length" @click="precargar">Precargar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
