import bcrypt from 'bcryptjs'

/** Costo de bcrypt: ~0,1–0,3 s en un celular, suficiente para una app local. */
const COSTO = 10

export function generarHash(clave: string): Promise<string> {
  return bcrypt.hash(clave, COSTO)
}

export function verificarClave(clave: string, hash: string): Promise<boolean> {
  return bcrypt.compare(clave, hash)
}
