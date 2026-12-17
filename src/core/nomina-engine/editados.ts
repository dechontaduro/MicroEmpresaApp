/**
 * Valores calculados que el usuario cambia a mano (casos excepcionales).
 *
 * Cada línea editada guarda el valor del motor en `valorCalculado`. Al volver
 * a calcular, las ediciones se pasan a las líneas nuevas que corresponden
 * (mismo tipo, concepto y período); los totales salen siempre de las líneas.
 */

export interface LineaValor {
  tipo: string
  concepto: string
  valor: number
  periodo?: string | null
  valorCalculado?: number | null
}

/**
 * Identifica una línea entre cálculos: tipo, concepto, período y cuántas
 * líneas iguales hay antes (p. ej. dos incapacidades en el mes).
 */
export function clavesDeLineas(lineas: readonly LineaValor[]): string[] {
  const vistas = new Map<string, number>()
  return lineas.map((l) => {
    const base = `${l.tipo}|${l.concepto}|${l.periodo ?? ''}`
    const n = vistas.get(base) ?? 0
    vistas.set(base, n + 1)
    return `${base}|${n}`
  })
}

/** Valores editados de un cálculo anterior, por clave de línea. */
export function valoresEditados(lineas: readonly LineaValor[]): Map<string, number> {
  const claves = clavesDeLineas(lineas)
  const editados = new Map<string, number>()
  lineas.forEach((l, i) => {
    if (l.valorCalculado != null) editados.set(claves[i]!, l.valor)
  })
  return editados
}

/**
 * Aplica a un cálculo nuevo los valores editados del anterior. Devuelve las
 * claves que ya no tienen línea (la edición se descarta).
 */
export function aplicarEditados<T extends LineaValor>(lineas: T[], editados: Map<string, number>): { aplicados: number; descartados: string[] } {
  const claves = clavesDeLineas(lineas)
  let aplicados = 0
  lineas.forEach((l, i) => {
    const manual = editados.get(claves[i]!)
    if (manual === undefined) return
    if (manual !== l.valor) {
      l.valorCalculado = l.valor
      l.valor = manual
      aplicados++
    } else l.valorCalculado = null
  })
  const usadas = new Set(claves)
  return { aplicados, descartados: [...editados.keys()].filter((k) => !usadas.has(k)) }
}

export interface TotalesLineas {
  devengado: number
  deducciones: number
  neto: number
  aportesEmpleador: number
  provisiones: number
}

/** Totales a partir de las líneas (igual que el motor). */
export function totalesDeLineas(lineas: readonly LineaValor[]): TotalesLineas {
  const suma = (tipo: string) => lineas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0)
  const devengado = suma('devengo')
  const deducciones = suma('deduccion')
  return { devengado, deducciones, neto: devengado - deducciones, aportesEmpleador: suma('aporte_empleador'), provisiones: suma('provision') }
}

/** Valida el valor que escribió el usuario. */
export function validarValorEditado(valor: number): string | null {
  if (!Number.isInteger(valor) || valor < 0) return 'El valor debe ser un número entero en pesos, cero o mayor.'
  if (valor > 1_000_000_000_000) return 'El valor es demasiado grande.'
  return null
}
