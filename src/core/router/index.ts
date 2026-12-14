import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { rutasInicio } from '@/modules/inicio/routes'
import { rutasParametros } from '@/modules/parametros/routes'

declare module 'vue-router' {
  interface RouteMeta {
    /** Título que se muestra en la barra superior. */
    titulo?: string
    /** Módulo al que pertenece la ruta (se usará para los permisos en la fase 1). */
    modulo?: string
  }
}

const rutas: RouteRecordRaw[] = [
  ...rutasInicio,
  ...rutasParametros,
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

// Se usa historial con "#" para que la PWA funcione en cualquier hosting estático
// sin configurar reescrituras de URL en el servidor.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: rutas,
  scrollBehavior: () => ({ top: 0 }),
})
