/** Bloqueo temporal después de varios intentos fallidos de ingreso. */

export const MAX_INTENTOS = 5
export const MINUTOS_BLOQUEO = 5

export function estaBloqueado(bloqueadoHasta: string | null, ahora: Date = new Date()): boolean {
  return !!bloqueadoHasta && new Date(bloqueadoHasta).getTime() > ahora.getTime()
}

/** Calcula el nuevo estado tras un intento fallido. */
export function registrarFallo(
  intentosPrevios: number,
  ahora: Date = new Date(),
): { intentosFallidos: number; bloqueadoHasta: string | null } {
  const intentos = intentosPrevios + 1
  if (intentos >= MAX_INTENTOS) {
    return { intentosFallidos: 0, bloqueadoHasta: new Date(ahora.getTime() + MINUTOS_BLOQUEO * 60_000).toISOString() }
  }
  return { intentosFallidos: intentos, bloqueadoHasta: null }
}
