import { describe, expect, it } from 'vitest'
import { tienePermiso } from '@/core/permisos'

describe('tienePermiso', () => {
  it('el administrador puede todo', () => {
    expect(tienePermiso({ esAdmin: true, permisos: [] }, 'nomina', 'editar')).toBe(true)
  })
  it('sin sesión no hay permisos', () => {
    expect(tienePermiso(null, 'nomina')).toBe(false)
  })
  it('respeta ver y editar del rol; editar implica ver', () => {
    const sujeto = {
      esAdmin: false,
      permisos: [
        { modulo: 'empleados', puedeVer: true, puedeEditar: false },
        { modulo: 'nomina', puedeVer: false, puedeEditar: true },
      ],
    }
    expect(tienePermiso(sujeto, 'empleados', 'ver')).toBe(true)
    expect(tienePermiso(sujeto, 'empleados', 'editar')).toBe(false)
    expect(tienePermiso(sujeto, 'nomina', 'ver')).toBe(true)
    expect(tienePermiso(sujeto, 'parametros', 'ver')).toBe(false)
  })
})
