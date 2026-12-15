import type { RouteRecordRaw } from 'vue-router'

const quincena = (v: unknown) => (v === 'primera' || v === 'segunda' ? v : undefined)

export const rutasNomina: RouteRecordRaw[] = [
  {
    path: '/nomina',
    component: () => import('./views/NominasView.vue'),
    meta: { titulo: 'Nómina', modulo: 'nomina' },
  },
  {
    path: '/nomina/:id(\\d+)',
    component: () => import('./views/NominaView.vue'),
    props: (r) => ({ id: Number(r.params.id), pago: quincena(r.query.pago) }),
    meta: { titulo: 'Nómina del mes', modulo: 'nomina' },
  },
  {
    path: '/nomina/:id(\\d+)/empleado/:contratoId(\\d+)',
    component: () => import('./views/DesprendibleView.vue'),
    props: (r) => ({ id: Number(r.params.id), contratoId: Number(r.params.contratoId), pago: quincena(r.query.pago) }),
    meta: { titulo: 'Desprendible', modulo: 'nomina' },
  },
]
