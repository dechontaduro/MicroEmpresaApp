<script setup lang="ts">
import { TIPOS_DOCUMENTO_EMPRESA, type TipoPersona } from '../schema'

export interface DatosEmpresaForm {
  nombre: string
  tipoDocumento: (typeof TIPOS_DOCUMENTO_EMPRESA)[number]
  documento: string
  tipoPersona: TipoPersona
  direccion: string
  telefono: string
  correo: string
}

const datos = defineModel<DatosEmpresaForm>({ required: true })
defineProps<{ compacto?: boolean }>()

const requerido = (v: string) => !!v?.trim() || 'Campo obligatorio'
const correoValido = (v: string) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Correo no válido'
</script>

<script lang="ts">
export function empresaFormVacia(): DatosEmpresaForm {
  return { nombre: '', tipoDocumento: 'NIT', documento: '', tipoPersona: 'natural', direccion: '', telefono: '', correo: '' }
}

/** Convierte el formulario en los datos que se guardan (vacíos → null). */
export function empresaDesdeForm(d: DatosEmpresaForm) {
  return {
    nombre: d.nombre.trim(),
    tipoDocumento: d.tipoDocumento,
    documento: d.documento.trim(),
    tipoPersona: d.tipoPersona,
    direccion: d.direccion.trim() || null,
    telefono: d.telefono.trim() || null,
    correo: d.correo.trim() || null,
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-2">
    <v-text-field v-model="datos.nombre" label="Nombre o razón social" :rules="[requerido]" />
    <v-row density="compact">
      <v-col cols="4" sm="3">
        <v-select v-model="datos.tipoDocumento" :items="TIPOS_DOCUMENTO_EMPRESA" label="Tipo" />
      </v-col>
      <v-col cols="8" sm="9">
        <v-text-field v-model="datos.documento" label="Número de documento" :rules="[requerido]" inputmode="numeric" />
      </v-col>
    </v-row>

    <div class="text-title-small mt-2">Tipo de empleador</div>
    <v-radio-group v-model="datos.tipoPersona" inline hide-details color="primary">
      <v-radio label="Persona natural" value="natural" />
      <v-radio label="Persona jurídica" value="juridica" />
    </v-radio-group>
    <div class="text-body-small text-medium-emphasis mb-2">
      Se usa para sugerir la exoneración de salud empleador, SENA e ICBF (art. 114-1 E.T.). La exoneración se confirma en los parámetros de cada año.
    </div>

    <template v-if="!compacto">
      <v-text-field v-model="datos.direccion" label="Dirección" />
      <v-row density="compact">
        <v-col cols="12" sm="6">
          <v-text-field v-model="datos.telefono" label="Teléfono" inputmode="tel" />
        </v-col>
        <v-col cols="12" sm="6">
          <v-text-field v-model="datos.correo" label="Correo" type="email" :rules="[correoValido]" />
        </v-col>
      </v-row>
    </template>
  </div>
</template>
