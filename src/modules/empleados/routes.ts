import type { RouteRecordRaw } from 'vue-router'

export const rutasEmpleados: RouteRecordRaw[] = [
  {
    path: '/empleados',
    component: () => import('./views/EmpleadosView.vue'),
    meta: { titulo: 'Empleados', modulo: 'empleados' },
  },
  {
    // La incorporación crea el contrato: también exige editar contratación (lo revisa la vista).
    path: '/empleados/nuevo',
    component: () => import('./views/IncorporarView.vue'),
    meta: { titulo: 'Incorporar empleado', modulo: 'empleados', requiereEditar: true },
  },
  {
    path: '/empleados/:id(\\d+)',
    component: () => import('./views/EmpleadoView.vue'),
    props: (r) => ({ id: Number(r.params.id) }),
    meta: { titulo: 'Empleado', modulo: 'empleados' },
  },
  {
    path: '/empleados/:id(\\d+)/editar',
    component: () => import('./views/EmpleadoFormView.vue'),
    props: (r) => ({ id: Number(r.params.id) }),
    meta: { titulo: 'Datos personales', modulo: 'empleados', requiereEditar: true },
  },
]
