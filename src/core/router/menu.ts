export interface OpcionMenu {
  titulo: string
  icono: string
  ruta: string
  /** Si se indica, la opción solo aparece con permiso de ver ese módulo. */
  modulo?: string
  /** En el celular, las opciones sin esta marca van en el botón "Más". */
  barraInferior?: boolean
}

/** Opciones del menú principal. Cada fase agrega aquí sus módulos. */
export const menuPrincipal: OpcionMenu[] = [
  { titulo: 'Inicio', icono: 'mdi-home-outline', ruta: '/', barraInferior: true },
  { titulo: 'Nómina', icono: 'mdi-cash-multiple', ruta: '/nomina', modulo: 'nomina', barraInferior: true },
  { titulo: 'Novedades', icono: 'mdi-calendar-alert-outline', ruta: '/novedades', modulo: 'novedades', barraInferior: true },
  { titulo: 'Liquidaciones', icono: 'mdi-calculator-variant-outline', ruta: '/liquidaciones', modulo: 'liquidaciones', barraInferior: true },
  { titulo: 'Empleados', icono: 'mdi-account-group-outline', ruta: '/empleados', modulo: 'empleados' },
  { titulo: 'Usuarios', icono: 'mdi-account-multiple-outline', ruta: '/usuarios', modulo: 'usuarios' },
  { titulo: 'Parámetros', icono: 'mdi-cog-outline', ruta: '/parametros', modulo: 'parametros' },
]
