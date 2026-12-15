<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { estaBloqueado } from '@/modules/auth/bloqueo'
import { useAuthStore } from '@/modules/auth/store'
import { listarUsuarios, type UsuarioConRol } from '../repository'

const auth = useAuthStore()
const usuarios = ref<UsuarioConRol[]>([])
const cargando = ref(true)
const puedeEditar = auth.puede('usuarios', 'editar')

onMounted(async () => {
  usuarios.value = await listarUsuarios()
  cargando.value = false
})

function iniciales(nombre: string) {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

function fecha(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : 'Nunca'
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="text-title-large flex-grow-1">Usuarios</div>
      <v-btn variant="tonal" prepend-icon="mdi-history" to="/usuarios/actividad">Actividad</v-btn>
      <v-btn v-if="puedeEditar" color="primary" prepend-icon="mdi-account-plus-outline" to="/usuarios/nuevo">Nuevo</v-btn>
    </div>

    <v-skeleton-loader v-if="cargando" type="list-item-avatar-two-line@3" />

    <v-card v-else>
      <v-list lines="two">
        <template v-for="(u, i) in usuarios" :key="u.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="puedeEditar ? `/usuarios/${u.id}` : undefined">
            <template #prepend>
              <v-avatar :color="u.activo ? 'primary' : 'grey'" variant="tonal">{{ iniciales(u.nombre) }}</v-avatar>
            </template>
            <v-list-item-title class="font-weight-medium">
              {{ u.nombre }}
              <span v-if="u.id === auth.usuario?.id" class="text-medium-emphasis">(tú)</span>
            </v-list-item-title>
            <v-list-item-subtitle>@{{ u.usuario }} · Último ingreso: {{ fecha(u.ultimoIngreso) }}</v-list-item-subtitle>
            <div class="d-flex flex-wrap ga-1 mt-1">
              <v-chip size="x-small" color="primary" variant="tonal">{{ u.rolNombre }}</v-chip>
              <v-chip v-if="!u.activo" size="x-small" color="grey" variant="tonal">Inactivo</v-chip>
              <v-chip v-if="estaBloqueado(u.bloqueadoHasta)" size="x-small" color="error" variant="tonal">Bloqueado</v-chip>
              <v-chip v-if="u.debeCambiarClave" size="x-small" color="warning" variant="tonal">Clave temporal</v-chip>
            </div>
            <template v-if="puedeEditar" #append>
              <v-icon>mdi-chevron-right</v-icon>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
  </div>
</template>
