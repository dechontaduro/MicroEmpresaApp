export interface OpcionMenu {
  titulo: string
  icono: string
  ruta: string
}

/** Opciones del menú principal. Cada fase agrega aquí sus módulos. */
export const menuPrincipal: OpcionMenu[] = [
  { titulo: 'Inicio', icono: 'mdi-home-outline', ruta: '/' },
  { titulo: 'Parámetros', icono: 'mdi-cog-outline', ruta: '/parametros' },
]
