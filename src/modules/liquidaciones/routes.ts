import type { RouteRecordRaw } from 'vue-router'
import type { TipoLiquidacion } from './schema'

const texto = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

export const rutasLiquidaciones: RouteRecordRaw[] = [
  {
    path: '/liquidaciones',
    component: () => import('./views/LiquidacionesView.vue'),
    meta: { titulo: 'Liquidaciones', modulo: 'liquidaciones' },
  },
  {
    path: '/liquidaciones/nueva',
    component: () => import('./views/NuevaLiquidacionView.vue'),
    props: (r) => ({
      contrato: r.query.contrato ? Number(r.query.contrato) : undefined,
      tipo: texto(r.query.tipo) as TipoLiquidacion | undefined,
      desde: texto(r.query.desde),
      hasta: texto(r.query.hasta),
      incluir: texto(r.query.incluir),
    }),
    meta: { titulo: 'Nueva liquidación', modulo: 'liquidaciones', requiereEditar: true },
  },
  {
    path: '/liquidaciones/:id(\\d+)',
    component: () => import('./views/LiquidacionView.vue'),
    props: (r) => ({ id: Number(r.params.id) }),
    meta: { titulo: 'Liquidación', modulo: 'liquidaciones' },
  },
]
