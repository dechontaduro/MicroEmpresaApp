import { hoyIso } from '@/core/utils/fechas'
import type { DatosEmpleado } from './schema'

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validarDocumento(tipo: string, documento: string): string | null {
  const d = documento.trim()
  if (!d) return 'Escribe el número de documento.'
  if (tipo === 'CC' || tipo === 'TI') {
    if (!/^\d{3,12}$/.test(d)) return 'Solo números, entre 3 y 12 dígitos.'
  } else if (!/^[A-Za-z0-9-]{3,20}$/.test(d)) {
    return 'Letras, números o guiones (3 a 20).'
  }
  return null
}

/** Devuelve la lista de errores del formulario de datos personales. */
export function validarEmpleado(e: DatosEmpleado, hoy = hoyIso()): string[] {
  const errores: string[] = []
  if (!e.nombres.trim()) errores.push('Escribe los nombres.')
  if (!e.apellidos.trim()) errores.push('Escribe los apellidos.')
  const doc = validarDocumento(e.tipoDocumento, e.documento)
  if (doc) errores.push(doc)
  if (e.correo && !CORREO.test(e.correo.trim())) errores.push('El correo no es válido.')
  if (e.fechaNacimiento && e.fechaNacimiento >= hoy) errores.push('La fecha de nacimiento debe ser anterior a hoy.')
  return errores
}

/** Limpia espacios y convierte los textos vacíos en null. */
export function normalizarEmpleado(e: DatosEmpleado): DatosEmpleado {
  const opcional = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)
  return {
    tipoDocumento: e.tipoDocumento,
    documento: e.documento.trim().toUpperCase(),
    nombres: e.nombres.trim().replace(/\s+/g, ' '),
    apellidos: e.apellidos.trim().replace(/\s+/g, ' '),
    fechaNacimiento: opcional(e.fechaNacimiento),
    telefono: opcional(e.telefono),
    correo: opcional(e.correo)?.toLowerCase() ?? null,
    direccion: opcional(e.direccion),
    banco: opcional(e.banco),
    tipoCuenta: e.numeroCuenta?.trim() ? (e.tipoCuenta ?? 'ahorros') : null,
    numeroCuenta: opcional(e.numeroCuenta),
    notas: opcional(e.notas),
  }
}

export function nombreCompleto(e: { nombres: string; apellidos: string }): string {
  return `${e.nombres} ${e.apellidos}`
}
