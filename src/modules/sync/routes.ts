import type { RouteRecordRaw } from 'vue-router'

export const rutasSync: RouteRecordRaw[] = [
  {
    path: '/sincronizacion',
    component: () => import('./views/SincronizacionView.vue'),
    meta: { titulo: 'Google Drive', modulo: 'sync' },
  },
]
