import { describe, expect, it } from 'vitest'
import { validarParametrosAnio } from '@/modules/parametros/validaciones'
import { FONDO_SOLIDARIDAD_BASE, PORCENTAJES_BASE, TARIFAS_ARL_BASE } from '@/modules/parametros/valores-oficiales'
import type { DatosParametrosAnio } from '@/modules/parametros/schema'

function base(cambios: Partial<DatosParametrosAnio> = {}): DatosParametrosAnio {
  return {
    anio: 2025,
    smmlv: 1_423_500,
    auxilioTransporte: 200_000,
    ...PORCENTAJES_BASE,
    aplicaExoneracion114: true,
    tarifasArl: { ...TARIFAS_ARL_BASE },
    fondoSolidaridad: FONDO_SOLIDARIDAD_BASE.map((t) => ({ ...t })),
    notas: null,
    ...cambios,
  }
}

describe('validarParametrosAnio', () => {
  it('acepta los valores de ley', () => {
    expect(validarParametrosAnio(base(), 'juridica')).toEqual({ errores: [], avisos: [] })
  })
  it('exige salario mínimo entero y positivo', () => {
    expect(validarParametrosAnio(base({ smmlv: 0 })).errores).toHaveLength(1)
    expect(validarParametrosAnio(base({ smmlv: 1000.5 })).errores).toHaveLength(1)
    expect(validarParametrosAnio(base({ smmlv: NaN })).errores).toHaveLength(1)
  })
  it('rechaza porcentajes fuera de rango', () => {
    expect(validarParametrosAnio(base({ caja: 120 })).errores[0]).toContain('Caja')
  })
  it('exige tramos del fondo de solidaridad continuos', () => {
    const tramos = [
      { desdeSmmlv: 4, hastaSmmlv: 16, porcentaje: 1 },
      { desdeSmmlv: 17, hastaSmmlv: null, porcentaje: 2 },
    ]
    expect(validarParametrosAnio(base({ fondoSolidaridad: tramos })).errores).toHaveLength(1)
  })
  it('avisa si una persona natural marca la exoneración', () => {
    const r = validarParametrosAnio(base({ aplicaExoneracion114: true }), 'natural')
    expect(r.errores).toEqual([])
    expect(r.avisos[0]).toContain('persona natural')
  })
})
