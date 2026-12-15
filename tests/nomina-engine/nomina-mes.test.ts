/**
 * Casos de nómina calculados a mano con los parámetros de 2025
 * (SMMLV $1.423.500, auxilio $200.000, salud 4 % + 8,5 %, pensión 4 % + 12 %,
 * caja 4 %, ICBF 3 %, SENA 2 %, ARL riesgo I 0,522 %).
 *
 * Redondeos: devengos y deducciones al peso; IBC al peso superior; aportes de
 * planilla (total por subsistema, ARL y parafiscales) al múltiplo de 100 superior.
 */
import { describe, expect, it } from 'vitest'
import {
  calcularNominaMes,
  ErrorNomina,
  semanasCotizacion,
  type ContratoNomina,
  type EntradaNomina,
  type LineaNomina,
  type ParametrosNomina,
  type ResultadoNomina,
} from '@/core/nomina-engine'
import { dias360 } from '@/core/utils/fechas'
import { pesoDia } from '@/core/nomina-engine/dias'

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
  fondoSolidaridad: [
    { desdeSmmlv: 4, hastaSmmlv: 16, porcentaje: 1 },
    { desdeSmmlv: 16, hastaSmmlv: 17, porcentaje: 1.2 },
    { desdeSmmlv: 17, hastaSmmlv: 18, porcentaje: 1.4 },
    { desdeSmmlv: 18, hastaSmmlv: 19, porcentaje: 1.6 },
    { desdeSmmlv: 19, hastaSmmlv: 20, porcentaje: 1.8 },
    { desdeSmmlv: 20, hastaSmmlv: null, porcentaje: 2 },
  ],
}
const SIN_EXONERACION: ParametrosNomina = { ...P2025, aplicaExoneracion114: false }

function contrato(cambios: Partial<ContratoNomina> = {}, salario = 1_423_500): ContratoNomina {
  return {
    id: 1,
    fechaIngreso: '2024-01-01',
    fechaRetiro: null,
    jornada: 'completa',
    diasSemana: null,
    modalidadCotizacion: 'mensual',
    aportaSalud: true,
    claseRiesgoArl: 'I',
    salarios: [{ vigenteDesde: '2024-01-01', tipoSalario: 'mensual', valor: salario }],
    ...cambios,
  }
}

function calcular(e: Partial<EntradaNomina> & { contrato: ContratoNomina }): ResultadoNomina {
  const r = calcularNominaMes({ anio: 2025, mes: 3, parametros: P2025, ...e })
  if (!r) throw new Error('Sin nómina')
  return r
}

/** Valor de cada concepto (sumando las líneas repetidas, p. ej. salario en dos tramos). */
function valores(r: ResultadoNomina): Record<string, number> {
  const v: Record<string, number> = {}
  for (const l of r.lineas) v[l.concepto] = (v[l.concepto] ?? 0) + l.valor
  return v
}

const linea = (r: ResultadoNomina, concepto: LineaNomina['concepto']) => r.lineas.find((l) => l.concepto === concepto)

describe('mes comercial', () => {
  it('cada mes completo suma 30 días y coincide con dias360 en cualquier tramo', () => {
    const suma = (desde: string, hasta: string) => {
      let total = 0
      for (let d = new Date(desde + 'T00:00:00Z'); d <= new Date(hasta + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
        const f = d.toISOString().slice(0, 10)
        total += pesoDia(f, f === desde)
      }
      return total
    }
    for (const [desde, hasta] of [
      ['2025-01-01', '2025-01-31'],
      ['2025-02-01', '2025-02-28'],
      ['2024-02-01', '2024-02-29'],
      ['2025-02-10', '2025-02-28'],
      ['2025-07-16', '2025-07-31'],
      ['2025-03-05', '2025-03-20'],
    ] as const)
      expect(suma(desde, hasta)).toBe(dias360(desde, hasta))
  })

  it('semanas de cotización del Decreto 2616', () => {
    expect([0, 1, 7, 8, 14, 15, 21, 22, 30].map(semanasCotizacion)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4])
  })
})

describe('casos calculados a mano', () => {
  it('1. Salario mínimo, mes completo, persona jurídica exonerada', () => {
    const r = calcular({ contrato: contrato() })
    // Salario 1.423.500; auxilio 200.000. IBC 1.423.500.
    // Salud: empleado 4 % = 56.940; total 4 % (exonerado) → 57.000; empleador 60 (ajuste al 100).
    // Pensión: empleado 56.940; total 16 % = 227.760 → 227.800; empleador 170.860.
    // ARL: 0,522 % = 7.430,67 → 7.500. Caja: 56.940 → 57.000. Sin ICBF ni SENA.
    // Provisiones: base 1.623.500; cesantías /12 = 135.291,67 → 135.292; intereses 12 % = 16.235;
    // prima 135.292; vacaciones 1.423.500 / 24 = 59.312,5 → 59.313.
    expect(valores(r)).toEqual({
      salario: 1_423_500,
      auxilio_transporte: 200_000,
      salud_empleado: 56_940,
      salud_empleador: 60,
      pension_empleado: 56_940,
      pension_empleador: 170_860,
      arl: 7_500,
      caja: 57_000,
      cesantias: 135_292,
      intereses_cesantias: 16_235,
      prima: 135_292,
      vacaciones_provision: 59_313,
    })
    expect(r.exonerado).toBe(true)
    expect(r.totales).toEqual({
      devengado: 1_623_500,
      deducciones: 113_880,
      neto: 1_509_620,
      aportesEmpleador: 235_420,
      provisiones: 346_132,
      costoTotal: 2_205_052,
    })
  })

  it('2. Ingreso el 10 de febrero, $2.000.000, persona natural sin exoneración, riesgo II', () => {
    const r = calcular({
      mes: 2,
      parametros: SIN_EXONERACION,
      contrato: contrato({ fechaIngreso: '2025-02-10', claseRiesgoArl: 'II', salarios: [{ vigenteDesde: '2025-02-10', tipoSalario: 'mensual', valor: 2_000_000 }] }),
    })
    // Días: del 10 al 28 de febrero = 21 (el 28 completa el mes de 30).
    // Salario 2.000.000 / 30 × 21 = 1.400.000; auxilio 200.000 / 30 × 21 = 140.000.
    // IBC 1.400.000 (el mínimo proporcional es 996.450).
    // Salud: 56.000 + empleador 8,5 % = 119.000 (total 175.000). Pensión: 56.000 + 168.000.
    // ARL II: 1,044 % = 14.616 → 14.700. Caja 56.000; ICBF 42.000; SENA 28.000.
    expect(r.dias.periodo).toBe(21)
    expect(r.desde).toBe('2025-02-10')
    expect(valores(r)).toMatchObject({
      salario: 1_400_000,
      auxilio_transporte: 140_000,
      salud_empleado: 56_000,
      salud_empleador: 119_000,
      pension_empleado: 56_000,
      pension_empleador: 168_000,
      arl: 14_700,
      caja: 56_000,
      icbf: 42_000,
      sena: 28_000,
    })
    expect(r.totales.neto).toBe(1_428_000)
    expect(r.totales.aportesEmpleador).toBe(427_700)
  })

  it('3. Aumento de salario el 16 de julio y régimen subsidiado (sin salud)', () => {
    const r = calcular({
      mes: 7,
      contrato: contrato({
        aportaSalud: false,
        salarios: [
          { vigenteDesde: '2025-01-01', tipoSalario: 'mensual', valor: 1_423_500 },
          { vigenteDesde: '2025-07-16', tipoSalario: 'mensual', valor: 1_600_000 },
        ],
      }),
    })
    // 1 al 15: 1.423.500 / 30 × 15 = 711.750. 16 al 31: 1.600.000 / 30 × 15 = 800.000 (el 31 no cuenta).
    // IBC 1.511.750. Pensión: 60.470; total 241.880 → 241.900; empleador 181.430.
    // ARL: 7.891,34 → 7.900. Caja: 60.470 → 60.500.
    const salarios = r.lineas.filter((l) => l.concepto === 'salario').map((l) => [l.dias, l.valor])
    expect(salarios).toEqual([
      [15, 711_750],
      [15, 800_000],
    ])
    expect(linea(r, 'salud_empleado')).toBeUndefined()
    expect(linea(r, 'salud_empleador')).toBeUndefined()
    expect(r.ibc.saludPension).toBe(1_511_750)
    expect(valores(r)).toMatchObject({ auxilio_transporte: 200_000, pension_empleado: 60_470, pension_empleador: 181_430, arl: 7_900, caja: 60_500 })
    expect(r.totales.neto).toBe(1_651_280)
  })

  it('4. Incapacidad general de 5 días con salario mínimo: sube al mínimo diario', () => {
    const r = calcular({
      mes: 4,
      contrato: contrato(),
      novedades: [{ tipo: 'incapacidad_general', fechaInicio: '2025-04-07', fechaFin: '2025-04-11' }],
    })
    // 66,67 % de 47.450 = 31.634,9 < mínimo diario → 47.450 por día.
    // Empleador (días 1 y 2) 94.900; EPS (días 3 a 5) 142.350. Trabajados 25: 1.186.250.
    // Auxilio 25 días: 166.666,67 → 166.667. IBC = 1.186.250 + 94.900 + 142.350 = 1.423.500.
    // ARL y caja solo sobre lo trabajado (1.186.250): ARL 6.192,23 → 6.200; caja 47.450 → 47.500.
    expect(linea(r, 'incapacidad_general_empleador')).toMatchObject({ dias: 2, valor: 94_900, pagador: 'empleador' })
    expect(linea(r, 'incapacidad_general_eps')).toMatchObject({ dias: 3, valor: 142_350, pagador: 'eps' })
    expect(valores(r)).toMatchObject({ salario: 1_186_250, auxilio_transporte: 166_667, arl: 6_200, caja: 47_500 })
    expect(r.ibc).toMatchObject({ saludPension: 1_423_500, arl: 1_186_250, parafiscales: 1_186_250 })
    expect(r.dias).toMatchObject({ laborados: 25, incapacidad: 5 })
  })

  it('5. Incapacidad general con salario de $3.000.000: 66,67 %, y 50 % desde el día 91', () => {
    const c = contrato({}, 3_000_000)
    const corta = calcular({ mes: 4, contrato: c, novedades: [{ tipo: 'incapacidad_general', fechaInicio: '2025-04-07', fechaFin: '2025-04-11' }] })
    // 100.000 × 66,67 % = 66.670 por día: empleador 133.340, EPS 200.010.
    expect(valores(corta)).toMatchObject({ incapacidad_general_empleador: 133_340, incapacidad_general_eps: 200_010 })

    // Prórroga que ya llevaba 89 días: el 7 de abril es el día 90 (66,67 %), del 8 al 11 van al 50 %.
    const larga = calcular({
      mes: 4,
      contrato: c,
      novedades: [{ tipo: 'incapacidad_general', fechaInicio: '2025-04-07', fechaFin: '2025-04-11', diasPrevios: 89 }],
    })
    const eps = larga.lineas.filter((l) => l.concepto === 'incapacidad_general_eps').map((l) => [l.dias, l.porcentaje, l.valor])
    expect(eps).toEqual([
      [1, 66.67, 66_670],
      [4, 50, 200_000],
    ])
    expect(linea(larga, 'incapacidad_general_empleador')).toBeUndefined()
  })

  it('6. Jornada por días, 13 días a $60.000, cotización por semanas', () => {
    const c = contrato({
      jornada: 'por_dias',
      diasSemana: 3,
      modalidadCotizacion: 'por_semanas',
      aportaSalud: false,
      salarios: [{ vigenteDesde: '2025-01-01', tipoSalario: 'diario', valor: 60_000 }],
    })
    const r = calcular({ mes: 9, contrato: c, diasLaborados: 13 })
    // Salario 780.000; auxilio 200.000 / 30 × 13 = 86.666,67 → 86.667.
    // 13 días = 2 semanas → mínimo 711.750; lo devengado es mayor: IBC 780.000.
    // Pensión 31.200 + 93.600 (total 124.800). ARL 4.071,6 → 4.100. Caja 31.200.
    expect(valores(r)).toMatchObject({ salario: 780_000, auxilio_transporte: 86_667, pension_empleado: 31_200, pension_empleador: 93_600, arl: 4_100, caja: 31_200 })

    const pocos = calcular({ mes: 9, contrato: c, diasLaborados: 5 })
    // 5 días = 1 semana → IBC mínimo 1.423.500 / 4 = 355.875 (lo devengado son 300.000).
    // Pensión: 14.235; total 56.940 → 57.000; empleador 42.765. ARL sobre 355.875: 1.857,67 → 1.900.
    expect(pocos.ibc.saludPension).toBe(355_875)
    expect(valores(pocos)).toMatchObject({ salario: 300_000, pension_empleado: 14_235, pension_empleador: 42_765, arl: 1_900, caja: 12_000 })
    expect(linea(pocos, 'pension_empleado')!.explicacion).toContain('1 semana')
  })

  it('7. Medio tiempo con cotización mensual: el IBC no baja de un salario mínimo', () => {
    const r = calcular({ mes: 10, contrato: contrato({ jornada: 'medio_tiempo' }, 711_750) })
    // Salario 711.750; auxilio completo 200.000. IBC mínimo 1.423.500 → salud y pensión del empleado 56.940.
    expect(r.ibc.saludPension).toBe(1_423_500)
    expect(valores(r)).toMatchObject({ salario: 711_750, auxilio_transporte: 200_000, salud_empleado: 56_940, pension_empleado: 56_940 })
    // Parafiscales sobre lo pagado: 711.750 × 4 % = 28.470 → 28.500.
    expect(valores(r).caja).toBe(28_500)
  })

  it('8. Licencia no remunerada de 5 días: solo pensión del empleador sobre esos días', () => {
    const r = calcular({ mes: 11, contrato: contrato(), novedades: [{ tipo: 'licencia_no_remunerada', fechaInicio: '2025-11-10', fechaFin: '2025-11-14' }] })
    // Salario 25 días 1.186.250; auxilio 166.667. IBC salud/pensión 1.186.250; IBC licencia 237.250.
    // Salud: 47.450; total 47.450 → 47.500; empleador 50.
    // Pensión: empleado 47.450; total 189.800 + 237.250 × 12 % (28.470) = 218.270 → 218.300; empleador 170.850.
    expect(r.ibc).toMatchObject({ saludPension: 1_186_250, pensionLicenciaNoRemunerada: 237_250 })
    expect(valores(r)).toMatchObject({ salario: 1_186_250, salud_empleado: 47_450, salud_empleador: 50, pension_empleado: 47_450, pension_empleador: 170_850 })
    expect(r.dias.licenciaNoRemunerada).toBe(5)
    // Las provisiones no cuentan los días de licencia no remunerada: (1.186.250 + 166.667) / 12 = 112.743.
    expect(valores(r).cesantias).toBe(112_743)
  })

  it('9. Vacaciones del 1 al 15 de diciembre', () => {
    const r = calcular({ mes: 12, contrato: contrato(), novedades: [{ tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-12-01', fechaFin: '2025-12-15' }] })
    // Vacaciones 711.750 y salario 711.750 (16 al 31 = 15 días). Auxilio solo por 15 días trabajados: 100.000.
    // ARL solo sobre lo trabajado: 711.750 × 0,522 % = 3.715,34 → 3.800. Caja sobre 1.423.500 → 57.000.
    expect(valores(r)).toMatchObject({ vacaciones: 711_750, salario: 711_750, auxilio_transporte: 100_000, arl: 3_800, caja: 57_000 })
    expect(r.ibc.saludPension).toBe(1_423_500)
  })

  it('10. Fondo de solidaridad, tope de exoneración y tope de 25 salarios mínimos', () => {
    // $6.000.000 = 4,21 mínimos: 1 % = 60.000. Exonerado (menos de 10 mínimos). Sin auxilio.
    const seis = calcular({ contrato: contrato({}, 6_000_000) })
    expect(valores(seis)).toMatchObject({ fondo_solidaridad: 60_000 })
    expect(linea(seis, 'auxilio_transporte')).toBeUndefined()
    expect(seis.exonerado).toBe(true)

    // $15.000.000 ≥ 10 mínimos: no hay exoneración aunque el año la tenga.
    const quince = calcular({ contrato: contrato({}, 15_000_000) })
    expect(quince.exonerado).toBe(false)
    expect(valores(quince)).toMatchObject({ icbf: 450_000, sena: 300_000, fondo_solidaridad: 150_000 })

    // $40.000.000: el IBC se limita a 25 mínimos (35.587.500); fondo 2 % = 711.750 → 711.800.
    const tope = calcular({ contrato: contrato({}, 40_000_000) })
    expect(tope.ibc.saludPension).toBe(35_587_500)
    expect(valores(tope).fondo_solidaridad).toBe(711_800)
  })

  it('11. Ingreso el 31: cuenta un día; contrato fuera del mes: sin nómina', () => {
    const r = calcular({ mes: 1, contrato: contrato({ fechaIngreso: '2025-01-31', salarios: [{ vigenteDesde: '2025-01-31', tipoSalario: 'mensual', valor: 1_423_500 }] }) })
    expect(r.dias.periodo).toBe(1)
    expect(valores(r).salario).toBe(47_450)
    expect(r.ibc.saludPension).toBe(47_450)

    expect(calcularNominaMes({ anio: 2025, mes: 3, parametros: P2025, contrato: contrato({ fechaRetiro: '2025-02-28' }) })).toBeNull()
    expect(calcularNominaMes({ anio: 2025, mes: 3, parametros: P2025, contrato: contrato({ fechaIngreso: '2025-04-01' }) })).toBeNull()
  })

  it('12. Retiro el 20 de marzo', () => {
    const r = calcular({ contrato: contrato({ fechaRetiro: '2025-03-20' }) })
    // 20 días: salario 949.000; auxilio 133.333,33 → 133.333.
    expect(r.hasta).toBe('2025-03-20')
    expect(valores(r)).toMatchObject({ salario: 949_000, auxilio_transporte: 133_333 })
  })
})

describe('datos incompletos o inconsistentes', () => {
  it('rechaza novedades que se cruzan', () => {
    expect(() =>
      calcular({
        contrato: contrato(),
        novedades: [
          { tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-03-01', fechaFin: '2025-03-10' },
          { tipo: 'incapacidad_general', fechaInicio: '2025-03-10', fechaFin: '2025-03-12' },
        ],
      }),
    ).toThrow(ErrorNomina)
  })

  it('la jornada por días exige los días trabajados y no más de los disponibles', () => {
    const c = contrato({ jornada: 'por_dias', diasSemana: 2, salarios: [{ vigenteDesde: '2025-01-01', tipoSalario: 'diario', valor: 60_000 }] })
    expect(() => calcular({ contrato: c })).toThrow(/días trabajados/)
    expect(() => calcular({ contrato: c, diasLaborados: 31 })).toThrow(/superan/)
  })

  it('falla si no hay salario vigente en algún día', () => {
    expect(() => calcular({ contrato: contrato({ salarios: [{ vigenteDesde: '2025-03-10', tipoSalario: 'mensual', valor: 1_423_500 }] }) })).toThrow(/No hay salario/)
  })

  it('avisa si se usan parámetros de otro año', () => {
    const r = calcularNominaMes({ anio: 2026, mes: 1, parametros: P2025, contrato: contrato() })!
    expect(r.avisos[0]).toMatch(/parámetros de 2025/)
  })
})
