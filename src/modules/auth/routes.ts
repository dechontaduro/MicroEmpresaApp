import type { RouteRecordRaw } from 'vue-router'

export const rutasAuth: RouteRecordRaw[] = [
  {
    path: '/bienvenida',
    component: () => import('./views/BienvenidaView.vue'),
    meta: { titulo: 'Bienvenida', publica: true, sinMarco: true },
  },
  {
    path: '/login',
    component: () => import('./views/LoginView.vue'),
    meta: { titulo: 'Ingresar', publica: true, sinMarco: true },
  },
  {
    path: '/cambiar-clave',
    component: () => import('./views/CambiarClaveView.vue'),
    meta: { titulo: 'Cambiar contraseña' },
  },
]
