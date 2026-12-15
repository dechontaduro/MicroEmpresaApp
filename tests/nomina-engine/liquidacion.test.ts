/**
 * Liquidaciones calculadas a mano con los parámetros de 2025
 * (SMMLV $1.423.500, auxilio $200.000). Fórmulas:
 * - Cesantías = (salario + auxilio) × días / 360, por año.
 * - Intereses = cesantías × días × 12 % / 360.
 * - Prima = (salario + auxilio) × días / 360, por semestre.
 * - Vacaciones = salario / 30 × (días × 15 / 360 − días hábiles disfrutados).
 * Todo al peso más cercano.
 */
import { describe, expect, it } from 'vitest'
import {
  calcularLiquidacion,
  ErrorNomina,
  GRUPOS_LIQUIDACION,
  type ContratoNomina,
  type EntradaLiquidacion,
  type ParametrosNomina,
  type ResultadoLiquidacion,
} from '@/core/nomina-engine'

const P2025: ParametrosNomina = {
  anio: 2025,
  smmlv: 1_423_500,
  auxilioTransporte: 200_000,
  topeAuxilioSmmlv: 2,
  saludEmpleado: 4,
  saludEmpleador: 8.5,
  pensionEmpleado: 4,
  pensionEmpleador: 12,
  caja: 4,
  icbf: 3,
  sena: 2,
  aplicaExoneracion114: true,
  incapacidadGeneral: 66.67,
  tarifasArl: { I: 0.522, II: 1.044, III: 2.436, IV: 4.35, V: 6.96 },
  fondoSolidaridad: [{ desdeSmmlv: 4, hastaSmmlv: null, porcentaje: 1 }],
}

const PRESTACIONES = ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones'] as const

function contrato(cambios: Partial<ContratoNomina> = {}): ContratoNomina {
  return {
    id: 1,
    fechaIngreso: '2024-06-01',
    fechaRetiro: null,
    jornada: 'completa',
    diasSemana: null,
    modalidadCotizacion: 'mensual',
    aportaSalud: true,
    claseRiesgoArl: 'I',
    salarios: [{ vigenteDesde: '2024-06-01', tipoSalario: 'mensual', valor: 1_423_500 }],
    ...cambios,
  }
}

function liquidar(cambios: Partial<EntradaLiquidacion> = {}): ResultadoLiquidacion {
  return calcularLiquidacion({
    contrato: contrato(),
    desde: '2025-01-01',
    hasta: '2025-12-31',
    parametros: { 2025: P2025 },
    incluir: PRESTACIONES,
    ...cambios,
  })
}

const valores = (r: ResultadoLiquidacion, concepto: string) => r.lineas.filter((l) => l.concepto === concepto).map((l) => l.valor)

describe('liquidación anual', () => {
  it('año completo con salario mínimo', () => {
    const r = liquidar()
    expect(r.dias).toBe(360)
    expect(valores(r, 'cesantias')).toEqual([1_623_500])
    expect(valores(r, 'intereses_cesantias')).toEqual([194_820])
    expect(valores(r, 'prima')).toEqual([811_750, 811_750])
    expect(r.diasVacacionesPendientes).toBe(15)
    expect(valores(r, 'vacaciones_compensadas')).toEqual([711_750])
    expect(r.totales.neto).toBe(1_623_500 + 194_820 + 1_623_500 + 711_750)
    expect(r.lineas.find((l) => l.concepto === 'prima')?.periodo).toBe('1.er semestre 2025')
  })

  it('ingreso a mitad de año y aumento en los últimos 3 meses: base promedio', () => {
    // 10 mar a 31 dic = 291 días. Salario $2.000.000 hasta sep (201 días) y $2.500.000 desde oct (90 días):
    // devengado $20.900.000; promedio = 20.900.000 × 30 / 291.
    const r = liquidar({
      contrato: contrato({
        fechaIngreso: '2025-03-10',
        salarios: [
          { vigenteDesde: '2025-03-10', tipoSalario: 'mensual', valor: 2_000_000 },
          { vigenteDesde: '2025-10-01', tipoSalario: 'mensual', valor: 2_500_000 },
        ],
      }),
    })
    expect(r.dias).toBe(291)
    // (20.900.000 + 200.000 × 291 / 30) / 12 = 1.903.333,33
    expect(valores(r, 'cesantias')).toEqual([1_903_333])
    // 1.903.333 × 291 × 12 % / 360 = 184.623,3
    expect(valores(r, 'intereses_cesantias')).toEqual([184_623])
    // 1.er semestre: 111 días con $2.000.000 fijo → 2.200.000 × 111 / 360 = 678.333,33
    // 2.º semestre: cambió en octubre → promedio (6.000.000 + 7.500.000) × 30 / 180 = 2.250.000; (2.250.000 + 200.000) × 180 / 360
    expect(valores(r, 'prima')).toEqual([678_333, 1_225_000])
    // Vacaciones con el salario vigente: 291 × 15 / 360 = 12,125 días × 83.333,33
    expect(valores(r, 'vacaciones_compensadas')).toEqual([1_010_417])
    expect(r.lineas.find((l) => l.concepto === 'cesantias')?.explicacion).toMatch(/promedio/)
  })

  it('jornada por días: base con lo devengado', () => {
    // 12 días al mes × $60.000 durante 6 meses = $4.320.000 en 180 días → promedio $720.000.
    // Auxilio pagado: 200.000 / 30 × 72 = $480.000 → promedio $80.000.
    const diasLaboradosPorMes = Object.fromEntries(['01', '02', '03', '04', '05', '06'].map((m) => [`2025-${m}`, 12]))
    const r = liquidar({
      contrato: contrato({ jornada: 'por_dias', diasSemana: 3, salarios: [{ vigenteDesde: '2024-06-01', tipoSalario: 'diario', valor: 60_000 }] }),
      hasta: '2025-06-30',
      diasLaboradosPorMes,
    })
    expect(valores(r, 'cesantias')).toEqual([400_000])
    expect(valores(r, 'intereses_cesantias')).toEqual([24_000])
    expect(valores(r, 'prima')).toEqual([400_000])
    // 7,5 días × 720.000 / 30
    expect(valores(r, 'vacaciones_compensadas')).toEqual([180_000])
  })

  it('jornada por días sin los días de un mes: error claro', () => {
    expect(() =>
      liquidar({
        contrato: contrato({ jornada: 'por_dias', diasSemana: 3, salarios: [{ vigenteDesde: '2024-06-01', tipoSalario: 'diario', valor: 60_000 }] }),
        hasta: '2025-02-28',
        diasLaboradosPorMes: { '2025-01': 12 },
      }),
    ).toThrow(/febrero 2025/)
  })

  it('licencia no remunerada y vacaciones disfrutadas', () => {
    const r = liquidar({
      novedades: [
        // 5 días de licencia no remunerada: el año cuenta 355 días.
        { tipo: 'licencia_no_remunerada', fechaInicio: '2025-03-03', fechaFin: '2025-03-07' },
        // 7 al 18 de julio: 11 días hábiles (lunes a sábado, sin el domingo 13).
        { tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-07-07', fechaFin: '2025-07-18' },
      ],
    })
    expect(r.dias).toBe(355)
    // 1.623.500 × 355 / 360 = 1.600.951,39
    expect(valores(r, 'cesantias')).toEqual([1_600_951])
    // 1.600.951 × 355 × 12 % / 360 = 189.445,9
    expect(valores(r, 'intereses_cesantias')).toEqual([189_446])
    // 1.er semestre 175 días: 1.623.500 × 175 / 360 = 789.201,39
    expect(valores(r, 'prima')).toEqual([789_201, 811_750])
    // 355 × 15 / 360 = 14,7917 − 11 = 3,7917 días × 47.450 = 179.914,6
    expect(r.diasVacacionesPendientes).toBe(3.79)
    expect(valores(r, 'vacaciones_compensadas')).toEqual([179_915])
  })
})

describe('lo ya pagado y los conceptos excluidos', () => {
  it('descuenta la prima ya pagada del semestre y deja la explicación', () => {
    const r = liquidar({ pagos: [{ concepto: 'prima', desde: '2025-01-01', hasta: '2025-06-30', valor: 811_750 }] })
    expect(valores(r, 'prima')).toEqual([0, 811_750])
    const s1 = r.lineas.find((l) => l.concepto === 'prima')!
    expect(s1.descontado).toBe(811_750)
    expect(s1.explicacion).toMatch(/ya pagado/)
    // Solo lo que queda por pagar se registra al oficializar.
    expect(r.pagos.filter((p) => p.concepto === 'prima')).toEqual([{ concepto: 'prima', desde: '2025-07-01', hasta: '2025-12-31', valor: 811_750 }])
  })

  it('un pago parcial descuenta solo su valor y un exceso avisa', () => {
    const r = liquidar({
      pagos: [
        { concepto: 'cesantias', desde: '2025-01-01', hasta: '2025-12-31', valor: 600_000 },
        { concepto: 'prima', desde: '2025-07-01', hasta: '2025-12-31', valor: 900_000 },
      ],
    })
    expect(valores(r, 'cesantias')).toEqual([1_023_500])
    // Los intereses se calculan sobre todas las cesantías del año.
    expect(valores(r, 'intereses_cesantias')).toEqual([194_820])
    expect(valores(r, 'prima')).toEqual([811_750, 0])
    expect(r.avisos.join(' ')).toMatch(/supera lo causado/)
  })

  it('vacaciones ya pagadas (días) se descuentan', () => {
    const r = liquidar({ pagos: [{ concepto: 'vacaciones', desde: '2025-01-01', hasta: '2025-12-31', valor: 474_500, dias: 10 }] })
    expect(r.diasVacacionesPendientes).toBe(5)
    expect(valores(r, 'vacaciones_compensadas')).toEqual([237_250])
  })

  it('solo liquida los conceptos incluidos', () => {
    const r = liquidar({ incluir: ['prima'] })
    expect(new Set(r.lineas.map((l) => l.concepto))).toEqual(new Set(['prima']))
    expect(r.totales.neto).toBe(1_623_500)
    expect(r.pagos.every((p) => p.concepto === 'prima')).toBe(true)
  })
})

describe('liquidación final por retiro', () => {
  it('prestaciones desde el 1 de enero y salario pendiente de marzo', () => {
    const r = liquidar({
      contrato: contrato({ fechaRetiro: '2025-03-20' }),
      hasta: '2025-03-20',
      incluir: GRUPOS_LIQUIDACION,
      salarioDesde: '2025-03-01',
    })
    expect(r.dias).toBe(80)
    // Salario 20 días × 47.450 y auxilio 200.000 / 30 × 20 (la nómina del mes recortada).
    expect(valores(r, 'salario')).toEqual([949_000])
    expect(valores(r, 'auxilio_transporte')).toEqual([133_333])
    expect(valores(r, 'salud_empleado')).toEqual([37_960])
    expect(valores(r, 'pension_empleado')).toEqual([37_960])
    // 1.623.500 × 80 / 360 = 360.777,78
    expect(valores(r, 'cesantias')).toEqual([360_778])
    expect(valores(r, 'intereses_cesantias')).toEqual([9_621])
    expect(valores(r, 'prima')).toEqual([360_778])
    // 80 × 15 / 360 = 3,33 días × 47.450
    expect(valores(r, 'vacaciones_compensadas')).toEqual([158_167])
    expect(r.totales.devengado).toBe(949_000 + 133_333 + 360_778 + 9_621 + 360_778 + 158_167)
    expect(r.totales.neto).toBe(1_895_757)
    expect(r.totales.aportesEmpleador).toBeGreaterThan(0)
    // Orden: salario y auxilio, prestaciones, deducciones, aportes.
    expect(r.lineas[0]!.concepto).toBe('salario')
    expect(r.lineas.at(-1)!.tipo).toBe('aporte_empleador')
  })

  it('recorta el rango al contrato y avisa', () => {
    const r = liquidar({ contrato: contrato({ fechaIngreso: '2025-07-01', salarios: [{ vigenteDesde: '2025-07-01', tipoSalario: 'mensual', valor: 1_423_500 }] }) })
    expect(r.desde).toBe('2025-07-01')
    expect(r.dias).toBe(180)
    expect(valores(r, 'prima')).toEqual([811_750])
    expect(r.avisos.join(' ')).toMatch(/desde la fecha de ingreso/)
  })

  it('exige los parámetros de cada año del rango', () => {
    expect(() => liquidar({ hasta: '2026-01-31' })).toThrow(ErrorNomina)
    expect(() => liquidar({ hasta: '2026-01-31' })).toThrow(/2026/)
  })

  it('cruza el año: cesantías e intereses por año, prima por semestre', () => {
    const P2026 = { ...P2025, anio: 2026 }
    const r = liquidar({ desde: '2025-07-01', hasta: '2026-03-30', parametros: { 2025: P2025, 2026: P2026 } })
    expect(valores(r, 'cesantias')).toEqual([811_750, 405_875])
    expect(r.lineas.filter((l) => l.concepto === 'prima').map((l) => l.periodo)).toEqual(['2.º semestre 2025', '1.er semestre 2026'])
    // 270 días × 15 / 360 = 11,25 días
    expect(r.diasVacacionesPendientes).toBe(11.25)
  })
})
