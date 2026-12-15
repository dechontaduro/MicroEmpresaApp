export interface OpcionMenu {
  titulo: string
  icono: string
  ruta: string
  /** Si se indica, la opción solo aparece con permiso de ver ese módulo. */
  modulo?: string
}

/** Opciones del menú principal. Cada fase agrega aquí sus módulos. */
export const menuPrincipal: OpcionMenu[] = [
  { titulo: 'Inicio', icono: 'mdi-home-outline', ruta: '/' },
  { titulo: 'Empleados', icono: 'mdi-account-group-outline', ruta: '/empleados', modulo: 'empleados' },
  { titulo: 'Usuarios', icono: 'mdi-account-multiple-outline', ruta: '/usuarios', modulo: 'usuarios' },
  { titulo: 'Parámetros', icono: 'mdi-cog-outline', ruta: '/parametros', modulo: 'parametros' },
]
