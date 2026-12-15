import { describe, expect, it, vi } from 'vitest'
import { mensajeError } from '@/core/utils/errores'

describe('mensajeError', () => {
  it('muestra los mensajes de negocio tal cual', () => {
    expect(mensajeError(new Error('La contraseña actual no es correcta.'))).toBe('La contraseña actual no es correcta.')
  })
  it('oculta los errores de SQL, que pueden traer datos sensibles', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    const e = new Error('Failed query: insert into usuarios ... params: $2b$10$hash', { cause: new Error('FOREIGN KEY constraint failed') })
    const texto = mensajeError(e)
    expect(texto).not.toContain('$2b$')
    expect(texto).toContain('error inesperado')
    consola.mockRestore()
  })
})
