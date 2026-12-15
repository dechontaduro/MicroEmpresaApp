<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/** Selector de mes: flechas para moverse y, tocando el nombre, elección directa de año y mes. */
const modelo = defineModel<{ anio: number; mes: number }>({ required: true })

const NOMBRES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const texto = computed(() => `${NOMBRES[modelo.value.mes - 1]} ${modelo.value.anio}`)
const menu = ref(false)
const anioMenu = ref(modelo.value.anio)
watch(menu, (v) => v && (anioMenu.value = modelo.value.anio))

function mover(delta: number) {
  const total = modelo.value.anio * 12 + (modelo.value.mes - 1) + delta
  modelo.value = { anio: Math.floor(total / 12), mes: (total % 12) + 1 }
}

function elegir(mes: number) {
  modelo.value = { anio: anioMenu.value, mes }
  menu.value = false
}
</script>

<template>
  <div class="d-flex align-center justify-center ga-2">
    <v-btn icon="mdi-chevron-left" variant="text" title="Mes anterior" @click="mover(-1)" />
    <v-menu v-model="menu" :close-on-content-click="false" location="bottom center">
      <template #activator="{ props: activador }">
        <v-btn v-bind="activador" variant="text" append-icon="mdi-menu-down" class="text-none text-title-medium" style="min-width: 170px" title="Elegir mes">
          {{ texto }}
        </v-btn>
      </template>
      <v-card width="300">
        <v-card-text>
          <div class="d-flex align-center justify-space-between mb-2">
            <v-btn icon="mdi-chevron-left" variant="text" size="small" title="Año anterior" @click="anioMenu--" />
            <div class="text-title-medium">{{ anioMenu }}</div>
            <v-btn icon="mdi-chevron-right" variant="text" size="small" title="Año siguiente" @click="anioMenu++" />
          </div>
          <v-row density="compact">
            <v-col v-for="(n, i) in NOMBRES" :key="n" cols="4">
              <v-btn
                block
                size="small"
                class="text-none"
                :variant="anioMenu === modelo.anio && i + 1 === modelo.mes ? 'flat' : 'text'"
                :color="anioMenu === modelo.anio && i + 1 === modelo.mes ? 'primary' : undefined"
                @click="elegir(i + 1)"
              >
                {{ n.slice(0, 3) }}
              </v-btn>
            </v-col>
          </v-row>
        </v-card-text>
      </v-card>
    </v-menu>
    <v-btn icon="mdi-chevron-right" variant="text" title="Mes siguiente" @click="mover(1)" />
  </div>
</template>
