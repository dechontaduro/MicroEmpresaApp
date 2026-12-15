export const LONGITUD_MINIMA_CLAVE = 8
/** bcrypt solo usa los primeros 72 bytes. */
export const LONGITUD_MAXIMA_CLAVE = 72

export function normalizarUsuario(usuario: string): string {
  return usuario.trim().toLowerCase()
}

/** Devuelve el mensaje de error o null si es válido. */
export function validarNombreUsuario(usuario: string): string | null {
  const u = normalizarUsuario(usuario)
  if (!/^[a-z0-9._-]{3,30}$/.test(u))
    return 'El usuario debe tener de 3 a 30 caracteres: letras sin tilde, números, punto, guion o guion bajo.'
  return null
}

export function validarClave(clave: string): string | null {
  if (clave.length < LONGITUD_MINIMA_CLAVE) return `La contraseña debe tener al menos ${LONGITUD_MINIMA_CLAVE} caracteres.`
  if (new TextEncoder().encode(clave).length > LONGITUD_MAXIMA_CLAVE) return 'La contraseña es demasiado larga.'
  if (!/[A-Za-zÀ-ÿ]/.test(clave) || !/\d/.test(clave)) return 'La contraseña debe tener al menos una letra y un número.'
  return null
}

export function validarNombrePersona(nombre: string): string | null {
  return nombre.trim().length >= 2 ? null : 'Escribe el nombre.'
}
