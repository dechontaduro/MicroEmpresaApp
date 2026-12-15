import { describe, expect, it } from 'vitest'
import { estaBloqueado, MAX_INTENTOS, registrarFallo } from '@/modules/auth/bloqueo'
import { normalizarUsuario, validarClave, validarNombreUsuario } from '@/modules/usuarios/validaciones'

describe('validaciones de usuario', () => {
  it('normaliza y valida el nombre de usuario', () => {
    expect(normalizarUsuario('  Admin ')).toBe('admin')
    expect(validarNombreUsuario('admin')).toBeNull()
    expect(validarNombreUsuario('juan.perez_1')).toBeNull()
    expect(validarNombreUsuario('ab')).not.toBeNull()
    expect(validarNombreUsuario('josé')).not.toBeNull()
    expect(validarNombreUsuario('con espacio')).not.toBeNull()
  })
  it('exige contraseñas de 8+ caracteres con letra y número', () => {
    expect(validarClave('corta1')).not.toBeNull()
    expect(validarClave('solamenteletras')).not.toBeNull()
    expect(validarClave('12345678')).not.toBeNull()
    expect(validarClave('clave2026')).toBeNull()
    expect(validarClave('ñandú2026')).toBeNull()
  })
})

describe('bloqueo por intentos fallidos', () => {
  const ahora = new Date('2026-01-10T12:00:00Z')
  it('bloquea al llegar al máximo de intentos', () => {
    let estado = { intentosFallidos: 0, bloqueadoHasta: null as string | null }
    for (let i = 1; i < MAX_INTENTOS; i++) {
      estado = registrarFallo(estado.intentosFallidos, ahora)
      expect(estado.bloqueadoHasta).toBeNull()
    }
    estado = registrarFallo(estado.intentosFallidos, ahora)
    expect(estado.bloqueadoHasta).toBe('2026-01-10T12:05:00.000Z')
    expect(estado.intentosFallidos).toBe(0)
  })
  it('el bloqueo vence', () => {
    expect(estaBloqueado('2026-01-10T12:05:00.000Z', ahora)).toBe(true)
    expect(estaBloqueado('2026-01-10T12:05:00.000Z', new Date('2026-01-10T12:05:01Z'))).toBe(false)
    expect(estaBloqueado(null, ahora)).toBe(false)
  })
})
