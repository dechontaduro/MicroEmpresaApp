import type { RouteRecordRaw } from 'vue-router'

export const rutasInicio: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('./views/InicioView.vue'),
    meta: { titulo: 'MicroEmpresa', modulo: 'inicio' },
  },
]
