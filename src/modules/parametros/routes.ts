import type { RouteRecordRaw } from 'vue-router'

export const rutasParametros: RouteRecordRaw[] = [
  {
    path: '/parametros',
    component: () => import('./views/ParametrosView.vue'),
    meta: { titulo: 'Parámetros', modulo: 'parametros' },
  },
  {
    path: '/parametros/empresa',
    component: () => import('./views/EmpresaView.vue'),
    meta: { titulo: 'Datos de la empresa', modulo: 'parametros' },
  },
  {
    path: '/parametros/anios/nuevo',
    component: () => import('./views/ParametroAnioView.vue'),
    meta: { titulo: 'Nuevo año', modulo: 'parametros', requiereEditar: true },
  },
  {
    path: '/parametros/anios/:anio(\\d+)',
    component: () => import('./views/ParametroAnioView.vue'),
    props: (r) => ({ anio: Number(r.params.anio) }),
    meta: { titulo: 'Parámetros del año', modulo: 'parametros' },
  },
]
