/**
 * Mensaje para mostrar al usuario. Los errores de consultas SQL incluyen la
 * sentencia y sus parámetros (p. ej. hashes de contraseñas): nunca se muestran;
 * se escriben en la consola y se muestra un texto genérico.
 */
export function mensajeError(e: unknown): string {
  const texto = e instanceof Error ? e.message : String(e)
  const esInterno = /failed query|sqlite_|constraint|no such (table|column)/i.test(texto) || (e instanceof Error && e.cause)
  if (esInterno) {
    console.error(e)
    return 'Ocurrió un error inesperado al guardar. Intenta de nuevo; si continúa, recarga la app.'
  }
  return texto
}

/** Error de una regla del negocio: su mensaje es para el usuario. */
export class ErrorNegocio extends Error {}

/** Lanza un ErrorNegocio con todos los errores encontrados, si hay alguno. */
export function exigirSinErrores(errores: (string | null)[]) {
  const reales = errores.filter((e): e is string => !!e)
  if (reales.length) throw new ErrorNegocio(reales.join(' '))
}
