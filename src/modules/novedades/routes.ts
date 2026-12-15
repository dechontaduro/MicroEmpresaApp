import type { RouteRecordRaw } from 'vue-router'

export const rutasNovedades: RouteRecordRaw[] = [
  {
    path: '/novedades',
    component: () => import('./views/NovedadesView.vue'),
    meta: { titulo: 'Novedades', modulo: 'novedades' },
  },
]
