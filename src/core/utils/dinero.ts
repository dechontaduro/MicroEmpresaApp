/** Los valores en pesos se manejan siempre como enteros. */

const formato = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
})

export function formatearPesos(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(valor)) return ''
  return formato.format(valor)
}

/** Redondea al peso más cercano (las mitades se redondean hacia arriba). */
export function redondearPesos(valor: number): number {
  return Math.sign(valor) * Math.round(Math.abs(valor))
}

export function formatearPorcentaje(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(valor)) return ''
  return `${valor.toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`
}
