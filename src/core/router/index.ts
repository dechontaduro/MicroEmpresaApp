import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { useBaseDatosStore } from '@/core/db/store'
import { useAuthStore } from '@/modules/auth/store'
import { rutasAuth } from '@/modules/auth/routes'
import { rutasContratacion } from '@/modules/contratacion/routes'
import { rutasEmpleados } from '@/modules/empleados/routes'
import { rutasInicio } from '@/modules/inicio/routes'
import { rutasLiquidaciones } from '@/modules/liquidaciones/routes'
import { rutasNomina } from '@/modules/nomina/routes'
import { rutasNovedades } from '@/modules/novedades/routes'
import { rutasParametros } from '@/modules/parametros/routes'
import { rutasSync } from '@/modules/sync/routes'
import { rutasUsuarios } from '@/modules/usuarios/routes'

declare module 'vue-router' {
  interface RouteMeta {
    /** Título que se muestra en la barra superior. */
    titulo?: string
    /** Módulo al que pertenece la ruta; se exige permiso de "ver". */
    modulo?: string
    /** Además exige permiso de "editar" en el módulo. */
    requiereEditar?: boolean
    /** Accesible sin sesión (login, bienvenida). */
    publica?: boolean
    /** Se muestra sin menú ni barra superior. */
    sinMarco?: boolean
  }
}

const rutas: RouteRecordRaw[] = [
  ...rutasAuth,
  ...rutasInicio,
  ...rutasEmpleados,
  ...rutasContratacion,
  ...rutasNovedades,
  ...rutasNomina,
  ...rutasLiquidaciones,
  ...rutasParametros,
  ...rutasUsuarios,
  ...rutasSync,
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

// Se usa historial con "#" para que la PWA funcione en cualquier hosting estático
// sin configurar reescrituras de URL en el servidor.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: rutas,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async (to) => {
  const baseDatos = useBaseDatosStore()
  await baseDatos.iniciar()
  // Si la base no abrió, App.vue muestra el error.
  if (baseDatos.estado !== 'lista') return true

  const auth = useAuthStore()
  await auth.restaurar()

  // Base sin usuarios: solo se puede crear la base o cargar una copia.
  if (!auth.hayUsuarios) return to.path === '/bienvenida' ? true : '/bienvenida'
  if (to.path === '/bienvenida') return auth.usuario ? '/' : '/login'

  if (to.meta.publica) return auth.usuario ? '/' : true
  if (!auth.usuario) return { path: '/login', query: to.fullPath !== '/' ? { volver: to.fullPath } : {} }

  if (auth.usuario.debeCambiarClave && to.path !== '/cambiar-clave') return '/cambiar-clave'

  if (to.meta.modulo && !auth.puede(to.meta.modulo, to.meta.requiereEditar ? 'editar' : 'ver')) return '/'
  return true
})
