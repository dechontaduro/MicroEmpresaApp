/** Sin letras o números que se confundan (0/O, 1/l/I). */
const LETRAS = 'abcdefghjkmnpqrstuvwxyz'
const NUMEROS = '23456789'

function aleatorio(max: number): number {
  const arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return arr[0]! % max
}

/** Clave temporal fácil de dictar: 6 letras + 4 números, p. ej. "hkmtpw4827". */
export function generarClaveTemporal(): string {
  let clave = ''
  for (let i = 0; i < 6; i++) clave += LETRAS[aleatorio(LETRAS.length)]
  for (let i = 0; i < 4; i++) clave += NUMEROS[aleatorio(NUMEROS.length)]
  return clave
}
