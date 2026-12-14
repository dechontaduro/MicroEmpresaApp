import { describe, expect, it } from 'vitest'
import { formatearPesos, redondearPesos } from '@/core/utils/dinero'

const sinEspacios = (s: string) => s.replace(/\s/g, '')

describe('dinero', () => {
  it('formatea pesos colombianos sin decimales', () => {
    expect(sinEspacios(formatearPesos(1_423_500))).toBe('$1.423.500')
    expect(formatearPesos(null)).toBe('')
  })
  it('redondea al peso más cercano', () => {
    expect(redondearPesos(1000.5)).toBe(1001)
    expect(redondearPesos(1000.49)).toBe(1000)
    expect(redondearPesos(-1000.5)).toBe(-1001)
  })
})
