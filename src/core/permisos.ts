/** Módulos de la app que se pueden autorizar por rol. Cada fase agrega los suyos. */
export const MODULOS = {
  parametros: 'Parámetros',
  usuarios: 'Usuarios',
  empleados: 'Empleados',
  contratacion: 'Contratación',
  novedades: 'Novedades',
  nomina: 'Nómina',
  liquidaciones: 'Liquidaciones',
  sync: 'Sincronización',
} as const

export type Modulo = keyof typeof MODULOS
export type Accion = 'ver' | 'editar'

export interface PermisoModulo {
  modulo: string
  puedeVer: boolean
  puedeEditar: boolean
}

export interface SujetoPermisos {
  esAdmin: boolean
  permisos: PermisoModulo[]
}

/** El administrador puede todo; los demás según su rol. Editar implica ver. */
export function tienePermiso(sujeto: SujetoPermisos | null, modulo: string, accion: Accion = 'ver'): boolean {
  if (!sujeto) return false
  if (sujeto.esAdmin) return true
  const p = sujeto.permisos.find((x) => x.modulo === modulo)
  if (!p) return false
  return accion === 'editar' ? p.puedeEditar : p.puedeVer || p.puedeEditar
}
