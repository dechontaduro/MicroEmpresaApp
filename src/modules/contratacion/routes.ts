import type { RouteRecordRaw } from 'vue-router'

export const rutasContratacion: RouteRecordRaw[] = [
  {
    path: '/empleados/:id(\\d+)/contratos/nuevo',
    component: () => import('./views/ContratoFormView.vue'),
    props: (r) => ({ empleadoId: Number(r.params.id) }),
    meta: { titulo: 'Contrato', modulo: 'contratacion', requiereEditar: true },
  },
  {
    path: '/contratos/:id(\\d+)/editar',
    component: () => import('./views/ContratoFormView.vue'),
    props: (r) => ({ contratoId: Number(r.params.id) }),
    meta: { titulo: 'Editar contrato', modulo: 'contratacion', requiereEditar: true },
  },
]
