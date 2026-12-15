import type { RouteRecordRaw } from 'vue-router'

export const rutasUsuarios: RouteRecordRaw[] = [
  {
    path: '/usuarios',
    component: () => import('./views/UsuariosView.vue'),
    meta: { titulo: 'Usuarios', modulo: 'usuarios' },
  },
  {
    path: '/usuarios/nuevo',
    component: () => import('./views/UsuarioFormView.vue'),
    meta: { titulo: 'Nuevo usuario', modulo: 'usuarios', requiereEditar: true },
  },
  {
    path: '/usuarios/actividad',
    component: () => import('./views/ActividadView.vue'),
    meta: { titulo: 'Actividad', modulo: 'usuarios' },
  },
  {
    path: '/usuarios/:id(\\d+)',
    component: () => import('./views/UsuarioFormView.vue'),
    props: (r) => ({ id: Number(r.params.id) }),
    meta: { titulo: 'Usuario', modulo: 'usuarios', requiereEditar: true },
  },
]
