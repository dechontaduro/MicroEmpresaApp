import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'
import type { CondicionesContrato } from '@/modules/contratacion/schema'
import type { DatosEmpleado } from '@/modules/empleados/schema'

const contexto = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/core/db/drizzle', () => ({
  get db() {
    return contexto.db
  },
}))

const contratacion = await import('@/modules/contratacion/servicio')
const nomina = await import('@/modules/nomina/servicio')
const liq = await import('@/modules/liquidaciones/servicio')
const repo = await import('@/modules/liquidaciones/repository')
const { guardarParametros, plantillaNuevoAnio } = await import('@/modules/parametros/repository')

const empleado = (documento: string, nombres = 'Ana'): DatosEmpleado => ({
  tipoDocumento: 'CC',
  documento,
  nombres,
  apellidos: 'Prueba',
  fechaNacimiento: null,
  telefono: null,
  correo: null,
  direccion: null,
  banco: null,
  tipoCuenta: null,
  numeroCuenta: null,
  notas: null,
})

const condiciones = (cambios: Partial<CondicionesContrato> = {}): CondicionesContrato => ({
  fechaIngreso: '2025-01-01',
  tipoContrato: 'indefinido',
  fechaFinPactada: null,
  cargo: 'Auxiliar',
  jornada: 'completa',
  diasSemana: null,
  periodicidadPago: 'mensual',
  modalidadCotizacion: 'mensual',
  aportaSalud: true,
  claseRiesgoArl: 'I',
  eps: null,
  afp: null,
  fondoCesantias: null,
  caja: null,
  observaciones: null,
  ...cambios,
})

let ana: number
const anual = (cambios: Partial<Parameters<typeof liq.simularLiquidacion>[0]> = {}) => ({
  contratoId: ana,
  tipo: 'anual' as const,
  desde: '2025-01-01',
  hasta: '2025-12-31',
  incluir: liq.PRESTACIONES,
  ...cambios,
})

beforeEach(async () => {
  contexto.db = (await crearBasePrueba()).db
  await guardarParametros({ ...(await plantillaNuevoAnio('juridica')), anio: 2025, smmlv: 1_423_500, auxilioTransporte: 200_000, aplicaExoneracion114: true })
  ;({ contratoId: ana } = await contratacion.incorporarEmpleado(empleado('1001'), { condiciones: condiciones(), salarioInicial: 1_423_500 }))
})

describe('liquidaciones', () => {
  it('simular no guarda nada', async () => {
    const { resultado, reemplaza } = await liq.simularLiquidacion(anual())
    expect(resultado.totales.neto).toBe(1_623_500 + 194_820 + 1_623_500 + 711_750)
    expect(reemplaza).toBeNull()
    expect(await repo.listarLiquidaciones()).toHaveLength(0)
  })

  it('volver a liquidar crea la v2 y conserva la v1 como reemplazada', async () => {
    const v1 = await liq.guardarLiquidacion(anual(), 'oficial', { usuarioId: 1 })
    expect(await repo.obtenerLiquidacion(v1)).toMatchObject({ estado: 'oficial', version: 1, anio: 2025, nombre: 'Ana Prueba' })
    expect((await repo.pagosDeContrato(ana)).map((p) => p.concepto).sort()).toEqual(['cesantias', 'intereses_cesantias', 'prima', 'prima', 'vacaciones'])

    // La v2 no descuenta lo que pagó la v1: la reemplaza.
    const { resultado, reemplaza } = await liq.simularLiquidacion(anual())
    expect(reemplaza?.id).toBe(v1)
    expect(resultado.totales.neto).toBe(4_153_570)

    // Un aumento desde noviembre cambia la v2.
    await contratacion.ajustarSalario(ana, { vigenteDesde: '2025-11-01', valor: 1_600_000, motivo: 'otro' })
    const v2 = await liq.guardarLiquidacion(anual(), 'oficial')
    expect(await repo.obtenerLiquidacion(v1)).toMatchObject({ estado: 'reemplazada', version: 1 })
    const nueva = (await repo.obtenerLiquidacion(v2))!
    expect(nueva).toMatchObject({ estado: 'oficial', version: 2 })
    expect(nueva.neto).toBeGreaterThan(4_153_570)
    // Los pagos ahora son los de la v2.
    const pagos = await repo.pagosDeContrato(ana)
    expect(new Set(pagos.map((p) => p.liquidacionId))).toEqual(new Set([v2]))
    expect((await repo.lineasDeLiquidacion(v2)).length).toBeGreaterThan(0)
  })

  it('descuenta la prima registrada a mano y una simulación se puede borrar', async () => {
    await liq.registrarPago({ contratoId: ana, concepto: 'prima', desde: '2025-01-01', hasta: '2025-06-30', valor: 811_750, dias: null, fechaPago: '2025-06-30', nota: 'Prima de junio' })
    const id = await liq.guardarLiquidacion(anual({ incluir: ['prima'] }), 'simulacion')
    const l = (await repo.obtenerLiquidacion(id))!
    expect(l).toMatchObject({ estado: 'simulacion', version: null, neto: 811_750 })
    // Una simulación no registra pagos.
    expect(await repo.pagosDeContrato(ana)).toHaveLength(1)
    await liq.eliminarLiquidacion(id)
    expect(await repo.obtenerLiquidacion(id)).toBeNull()
  })

  it('las oficiales y sus pagos no se borran', async () => {
    const id = await liq.guardarLiquidacion(anual(), 'oficial')
    await expect(liq.eliminarLiquidacion(id)).rejects.toThrow(/no se borran/)
    const [pago] = await repo.pagosDeContrato(ana)
    await expect(liq.eliminarPago(pago!.id)).rejects.toThrow(/volver a liquidar/)
    await expect(contratacion.eliminarContrato(ana)).rejects.toThrow(/liquidaciones/)
  })

  it('valida los pagos registrados a mano', async () => {
    const base = { contratoId: ana, concepto: 'vacaciones' as const, desde: '2025-01-01', hasta: '2025-12-31', valor: 474_500, dias: null, fechaPago: null, nota: null }
    await expect(liq.registrarPago(base)).rejects.toThrow(/días de vacaciones/)
    await expect(liq.registrarPago({ ...base, dias: 10, desde: '2024-01-01' })).rejects.toThrow(/dentro del contrato/)
    const id = await liq.registrarPago({ ...base, dias: 10 })
    const { resultado } = await liq.simularLiquidacion(anual({ incluir: ['vacaciones'] }))
    expect(resultado.diasVacacionesPendientes).toBe(5)
    await liq.eliminarPago(id)
    expect(await repo.pagosDeContrato(ana)).toHaveLength(0)
  })

  it('final por retiro: rango sugerido y salario desde el último mes cerrado', async () => {
    await expect(liq.rangoSugerido(ana, 'final_retiro')).rejects.toThrow(/retiro/)
    const febrero = await nomina.generarNomina(2025, 2)
    await nomina.cerrarNomina(febrero, null)
    await contratacion.registrarRetiro(ana, { fecha: '2025-03-20', motivo: 'renuncia' })

    const rango = await liq.rangoSugerido(ana, 'final_retiro')
    expect(rango).toEqual({ desde: '2025-01-01', hasta: '2025-03-20' })
    const { resultado, salarioDesde } = await liq.simularLiquidacion({ contratoId: ana, tipo: 'final_retiro', ...rango, incluir: liq.INCLUIR_POR_TIPO.final_retiro })
    // Enero no tiene nómina cerrada, pero el salario pendiente empieza después de la última cerrada (febrero).
    expect(salarioDesde).toBe('2025-03-01')
    expect(resultado.lineas.filter((l) => l.concepto === 'salario').map((l) => l.valor)).toEqual([949_000])
    expect(resultado.totales.neto).toBe(1_895_757)
  })

  it('jornada por días toma los días de las nóminas y avisa si faltan', async () => {
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('2002', 'Beto'), {
      condiciones: condiciones({ jornada: 'por_dias', diasSemana: 3, fechaIngreso: '2025-02-01' }),
      salarioInicial: 60_000,
    })
    const peticion = { contratoId, tipo: 'parcial' as const, desde: '2025-02-01', hasta: '2025-03-31', incluir: ['prima' as const] }
    await expect(liq.simularLiquidacion(peticion)).rejects.toThrow(/días trabajados de febrero 2025: genera la nómina/)
    for (const mes of [2, 3]) {
      const id = await nomina.generarNomina(2025, mes)
      await nomina.recalcularNomina(id, { [contratoId]: 12 })
    }
    const { resultado } = await liq.simularLiquidacion(peticion)
    // 24 días × 60.000 = 1.440.000 en 60 días → promedio mensual 720.000; auxilio 200.000 × 24 / 60 = 80.000.
    // Prima = (720.000 + 80.000) × 60 / 360 = 133.333,33
    expect(resultado.lineas.find((l) => l.concepto === 'prima')?.valor).toBe(133_333)
  })

  it('exige los parámetros de los años del rango', async () => {
    await expect(liq.simularLiquidacion(anual({ hasta: '2026-01-31' }))).rejects.toThrow(/parámetros de 2026/)
  })
})
