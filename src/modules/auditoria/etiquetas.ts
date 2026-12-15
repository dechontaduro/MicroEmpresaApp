import { MODULOS } from '@/core/permisos'

const ACCIONES: Record<string, string> = {
  ingreso: 'Ingresó',
  ingreso_fallido: 'Intento de ingreso fallido',
  bloqueo: 'Usuario bloqueado por intentos fallidos',
  salida: 'Cerró sesión',
  cambiar_clave: 'Cambió su contraseña',
  crear_base: 'Creó la base de datos',
  cargar_copia: 'Cargó una copia de la base',
  subir: 'Subió la base a Google Drive',
  bajar: 'Bajó la base de Google Drive',
  crear: 'Creó',
  editar: 'Editó',
  eliminar: 'Eliminó',
  precargar: 'Precargó',
  restablecer_clave: 'Restableció la contraseña',
  desbloquear: 'Desbloqueó',
  incorporar: 'Incorporó',
  reingreso: 'Registró el reingreso en',
  ajustar_salario: 'Ajustó el salario del',
  eliminar_salario: 'Borró un ajuste de salario del',
  retiro: 'Registró el retiro del',
  anular_retiro: 'Anuló el retiro del',
  generar: 'Generó',
  cerrar: 'Cerró',
  reabrir: 'Reabrió',
  simular: 'Guardó una simulación de',
  oficializar: 'Liquidó oficialmente',
  registrar_pago: 'Registró un pago de prestaciones del',
  eliminar_pago: 'Borró un pago de prestaciones del',
}

const ENTIDADES: Record<string, string> = {
  usuario: 'usuario',
  empresa: 'datos de la empresa',
  parametros_anio: 'parámetros del año',
  empleado: 'empleado',
  contrato: 'contrato',
  novedad: 'novedad',
  nomina: 'nómina',
  liquidacion: 'liquidación',
}

export function etiquetaModulo(modulo: string): string {
  if (modulo === 'auth') return 'Sesión'
  return MODULOS[modulo as keyof typeof MODULOS] ?? modulo
}

export function describirEvento(e: { accion: string; entidad: string | null; entidadId: string | null }): string {
  const accion = ACCIONES[e.accion] ?? e.accion
  // "Cambió su contraseña" ya dice sobre quién fue la acción.
  if (!e.entidad || e.accion === 'cambiar_clave') return accion
  const entidad = ENTIDADES[e.entidad] ?? e.entidad
  return `${accion} ${entidad}${e.entidadId ? ` ${['usuario', 'empleado', 'contrato', 'novedad', 'liquidacion'].includes(e.entidad) ? '#' : ''}${e.entidadId}` : ''}`
}
