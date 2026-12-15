<script setup lang="ts">
import { NOMBRES_TIPO_DOCUMENTO, TIPOS_DOCUMENTO_PERSONA, type DatosEmpleado } from '../schema'
import { validarDocumento } from '../validaciones'

const datos = defineModel<DatosEmpleado>({ required: true })

const tiposDocumento = TIPOS_DOCUMENTO_PERSONA.map((t) => ({ title: `${t} · ${NOMBRES_TIPO_DOCUMENTO[t]}`, value: t }))
const requerido = (v: string) => !!v?.trim() || 'Campo obligatorio'
const reglaDocumento = (v: string) => validarDocumento(datos.value.tipoDocumento, v ?? '') ?? true
const correoValido = (v: string | null) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Correo no válido'
</script>

<script lang="ts">
export function empleadoVacio(): DatosEmpleado {
  return {
    tipoDocumento: 'CC',
    documento: '',
    nombres: '',
    apellidos: '',
    fechaNacimiento: null,
    telefono: null,
    correo: null,
    direccion: null,
    banco: null,
    tipoCuenta: 'ahorros',
    numeroCuenta: null,
    notas: null,
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-2">
    <v-row density="compact">
      <v-col cols="12" sm="6"><v-text-field v-model="datos.nombres" label="Nombres" :rules="[requerido]" autocapitalize="words" /></v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.apellidos" label="Apellidos" :rules="[requerido]" autocapitalize="words" /></v-col>
      <v-col cols="12" sm="6">
        <v-select v-model="datos.tipoDocumento" :items="tiposDocumento" label="Tipo de documento" />
      </v-col>
      <v-col cols="12" sm="6">
        <v-text-field
          v-model="datos.documento"
          label="Número de documento"
          :rules="[reglaDocumento]"
          :inputmode="datos.tipoDocumento === 'CC' || datos.tipoDocumento === 'TI' ? 'numeric' : 'text'"
        />
      </v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.fechaNacimiento" label="Fecha de nacimiento" type="date" clearable /></v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.telefono" label="Teléfono" inputmode="tel" /></v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.correo" label="Correo" type="email" :rules="[correoValido]" /></v-col>
      <v-col cols="12" sm="6"><v-text-field v-model="datos.direccion" label="Dirección" /></v-col>
    </v-row>

    <div class="text-title-small mt-2">Cuenta para el pago</div>
    <v-row density="compact">
      <v-col cols="12" sm="4"><v-text-field v-model="datos.banco" label="Banco o billetera" /></v-col>
      <v-col cols="5" sm="3">
        <v-select
          v-model="datos.tipoCuenta"
          :items="[{ title: 'Ahorros', value: 'ahorros' }, { title: 'Corriente', value: 'corriente' }]"
          label="Tipo"
        />
      </v-col>
      <v-col cols="7" sm="5"><v-text-field v-model="datos.numeroCuenta" label="Número de cuenta" inputmode="numeric" /></v-col>
    </v-row>
    <v-textarea v-model="datos.notas" label="Notas" rows="2" auto-grow />
  </div>
</template>
