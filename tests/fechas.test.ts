import { describe, expect, it } from 'vitest'
import { dias360, diasDelMes, partesFecha } from '@/core/utils/fechas'

describe('dias360', () => {
  it('un año completo son 360 días', () => {
    expect(dias360('2025-01-01', '2025-12-31')).toBe(360)
  })
  it('un mismo día cuenta 1', () => {
    expect(dias360('2025-03-10', '2025-03-10')).toBe(1)
  })
  it('febrero completo cuenta 30 días (año normal y bisiesto)', () => {
    expect(dias360('2025-02-01', '2025-02-28')).toBe(30)
    expect(dias360('2024-02-01', '2024-02-29')).toBe(30)
  })
  it('un mes de 31 días cuenta 30', () => {
    expect(dias360('2025-01-01', '2025-01-31')).toBe(30)
  })
  it('primer semestre son 180 días', () => {
    expect(dias360('2025-01-01', '2025-06-30')).toBe(180)
  })
  it('ingreso a mitad de mes', () => {
    expect(dias360('2025-03-16', '2025-03-31')).toBe(15)
    expect(dias360('2025-03-16', '2025-12-31')).toBe(285)
  })
  it('periodo entre años', () => {
    expect(dias360('2024-07-01', '2025-06-30')).toBe(360)
  })
  it('rechaza rangos invertidos y fechas inválidas', () => {
    expect(() => dias360('2025-05-01', '2025-04-30')).toThrow()
    expect(() => partesFecha('2025-02-30')).toThrow()
    expect(() => partesFecha('01/02/2025')).toThrow()
  })
})

describe('diasDelMes', () => {
  it('maneja años bisiestos', () => {
    expect(diasDelMes(2024, 2)).toBe(29)
    expect(diasDelMes(2025, 2)).toBe(28)
    expect(diasDelMes(2025, 12)).toBe(31)
  })
})
