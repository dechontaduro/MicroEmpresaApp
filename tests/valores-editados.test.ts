import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'
import type { CondicionesContrato } from '@/modules/contratacion/schema'
import type { DatosEmpleado } from '@/modules/empleados/schema'
import { aplicarEditados, clavesDeLineas, totalesDeLineas, valoresEditados } from '@/core/nomina-engine/editados'
import { describirEvento } from '@/modules/auditoria/etiquetas'

const contexto = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/core/db/drizzle', () => ({
  get db() {
    return contexto.db
  },
}))

const contratacion = await import('@/modules/contratacion/servicio')
const nomina = await import('@/modules/nomina/servicio')
const repoNomina = await import('@/modules/nomina/repository')
const liquidaciones = await import('@/modules/liquidaciones/servicio')
const repoLiquidaciones = await import('@/modules/liquidaciones/repository')
const { guardarParametros, plantillaNuevoAnio } = await import('@/modules/parametros/repository')
const { listarAuditoria } = await import('@/modules/auditoria/repository')

function empleado(documento: string, nombres: string): DatosEmpleado {
  return {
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
  }
}

function condiciones(cambios: Partial<CondicionesContrato> = {}): CondicionesContrato {
  return {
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
  }
}

let contratoAna: number
let contratoBeto: number

beforeEach(async () => {
  contexto.db = (await crearBasePrueba()).db
  await guardarParametros({ ...(await plantillaNuevoAnio('juridica')), anio: 2025, smmlv: 1_423_500, auxilioTransporte: 200_000, aplicaExoneracion114: true })
  ;({ contratoId: contratoAna } = await contratacion.incorporarEmpleado(empleado('1001', 'Ana'), { condiciones: condiciones(), salarioInicial: 1_423_500 }))
  ;({ contratoId: contratoBeto } = await contratacion.incorporarEmpleado(empleado('1002', 'Beto'), {
    condiciones: condiciones({ periodicidadPago: 'quincenal' }),
    salarioInicial: 1_423_500,
  }))
})

async function lineaDe(nominaId: number, contratoId: number, concepto: string, tipo = 'devengo') {
  const fila = (await repoNomina.obtenerEmpleadoNomina(nominaId, contratoId))!
  const linea = (await repoNomina.lineasDeEmpleados([fila.id])).find((l) => l.concepto === concepto && l.tipo === tipo)!
  return { fila, linea }
}

describe('valores editados: funciones', () => {
  it('identifica las líneas por tipo, concepto, período y orden', () => {
    const lineas = [
      { tipo: 'devengo', concepto: 'incapacidad', valor: 1 },
      { tipo: 'devengo', concepto: 'incapacidad', valor: 2 },
      { tipo: 'devengo', concepto: 'prima', periodo: '1.er semestre 2025', valor: 3 },
    ]
    expect(clavesDeLineas(lineas)).toEqual(['devengo|incapacidad||0', 'devengo|incapacidad||1', 'devengo|prima|1.er semestre 2025|0'])
  })

  it('pasa los editados al cálculo nuevo y descarta los que ya no tienen línea', () => {
    const editados = valoresEditados([
      { tipo: 'devengo', concepto: 'salario', valor: 900, valorCalculado: 1000 },
      { tipo: 'devengo', concepto: 'auxilio_transporte', valor: 200, valorCalculado: null },
      { tipo: 'devengo', concepto: 'incapacidad', valor: 50, valorCalculado: 80 },
    ])
    const nuevas = [
      { tipo: 'devengo', concepto: 'salario', valor: 1100, valorCalculado: null as number | null },
      { tipo: 'deduccion', concepto: 'salud_empleado', valor: 40, valorCalculado: null as number | null },
    ]
    expect(aplicarEditados(nuevas, editados)).toEqual({ aplicados: 1, descartados: ['devengo|incapacidad||0'] })
    expect(nuevas[0]).toMatchObject({ valor: 900, valorCalculado: 1100 })
    expect(totalesDeLineas(nuevas)).toMatchObject({ devengado: 900, deducciones: 40, neto: 860 })
  })

  it('describe el cambio en la actividad', () => {
    const texto = describirEvento({
      accion: 'editar_valor',
      entidad: 'nomina',
      entidadId: '2025-03',
      detalle: { empleado: 'Ana Prueba', concepto: 'salario', calculado: 1_000_000, anterior: 1_000_000, nuevo: 1_200_000 },
    })
    expect(texto).toMatch(/^Editó a mano un valor de nómina 2025-03: Salario de Ana Prueba, \$\s?1\.000\.000 → \$\s?1\.200\.000 \(calculado \$\s?1\.000\.000\)$/)
  })
})

describe('editar valores de la nómina', () => {
  it('rehace los totales, guarda el calculado, queda en la actividad y se puede restaurar', async () => {
    const id = await nomina.generarNomina(2025, 3)
    const { fila: antes, linea } = await lineaDe(id, contratoAna, 'salario')
    expect(linea.valor).toBe(1_423_500)

    await nomina.editarValorNomina(linea.id, 1_523_500)
    const { fila, linea: editada } = await lineaDe(id, contratoAna, 'salario')
    expect(editada).toMatchObject({ valor: 1_523_500, valorCalculado: 1_423_500 })
    expect(fila).toMatchObject({ devengado: antes.devengado + 100_000, neto: antes.neto + 100_000, deducciones: antes.deducciones })

    const [evento] = await listarAuditoria()
    expect(evento).toMatchObject({ modulo: 'nomina', accion: 'editar_valor', entidadId: '2025-03' })
    expect(evento!.detalle).toMatchObject({ concepto: 'salario', calculado: 1_423_500, anterior: 1_423_500, nuevo: 1_523_500 })

    // Volver a calcular conserva lo editado.
    await nomina.recalcularNomina(id)
    expect((await lineaDe(id, contratoAna, 'salario')).linea).toMatchObject({ valor: 1_523_500, valorCalculado: 1_423_500 })
    expect((await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!.neto).toBe(antes.neto + 100_000)

    const actual = (await lineaDe(id, contratoAna, 'salario')).linea
    await nomina.editarValorNomina(actual.id, null)
    expect((await lineaDe(id, contratoAna, 'salario')).linea).toMatchObject({ valor: 1_423_500, valorCalculado: null })
    expect((await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!.neto).toBe(antes.neto)
    expect((await listarAuditoria())[0]).toMatchObject({ accion: 'restaurar_valor' })
  })

  it('cambia la primera quincena si aún no se pagó', async () => {
    const id = await nomina.generarNomina(2025, 3)
    const { fila, linea } = await lineaDe(id, contratoBeto, 'salario')
    expect(fila.pagoPrimeraQuincena).toBe(811_750)
    await nomina.editarValorNomina(linea.id, 1_623_500)
    expect((await repoNomina.obtenerEmpleadoNomina(id, contratoBeto))!.pagoPrimeraQuincena).toBe(911_750)

    // Con la primera quincena pagada ya no cambia.
    await nomina.marcarPrimeraPagada(id, true)
    const salario = (await lineaDe(id, contratoBeto, 'salario')).linea
    await nomina.editarValorNomina(salario.id, 1_423_500)
    expect((await repoNomina.obtenerEmpleadoNomina(id, contratoBeto))!.pagoPrimeraQuincena).toBe(911_750)
  })

  it('solo en borrador; al cerrar se conserva y la prima editada queda como pagada', async () => {
    const id = await nomina.generarNomina(2025, 6)
    const { linea: prima } = await lineaDe(id, contratoAna, 'prima')
    expect(prima.valor).toBe(811_750)
    await nomina.editarValorNomina(prima.id, 800_000)
    await expect(nomina.editarValorNomina(prima.id, -1)).rejects.toThrow(/cero o mayor/)

    await nomina.cerrarNomina(id, null)
    const cerrada = (await lineaDe(id, contratoAna, 'prima')).linea
    expect(cerrada).toMatchObject({ valor: 800_000, valorCalculado: 811_750 })
    expect(await repoLiquidaciones.pagosDeContrato(contratoAna)).toMatchObject([{ concepto: 'prima', valor: 800_000, origen: 'nomina' }])
    await expect(nomina.editarValorNomina(cerrada.id, 700_000)).rejects.toThrow(/está cerrada/)
  })
})

describe('editar valores de la liquidación', () => {
  const solicitud = () => ({ contratoId: contratoAna, tipo: 'parcial' as const, desde: '2025-01-01', hasta: '2025-06-30', incluir: ['prima' as const] })

  it('los pagos salen de las líneas igual que en el motor', async () => {
    const { resultado } = await liquidaciones.simularLiquidacion({ ...solicitud(), incluir: ['cesantias', 'intereses_cesantias', 'prima', 'vacaciones'] })
    expect(liquidaciones.pagosDeLineas(resultado.lineas)).toEqual(resultado.pagos)
  })

  it('se editan en la simulación y se oficializa con lo editado', async () => {
    const id = await liquidaciones.guardarLiquidacion(solicitud(), 'simulacion')
    const [prima] = await repoLiquidaciones.lineasDeLiquidacion(id)
    expect(prima).toMatchObject({ concepto: 'prima', valor: 811_750 })
    await liquidaciones.editarValorLiquidacion(prima!.id, 800_000)
    expect(await repoLiquidaciones.obtenerLiquidacion(id)).toMatchObject({ devengado: 800_000, neto: 800_000 })
    expect((await listarAuditoria())[0]).toMatchObject({ modulo: 'liquidaciones', accion: 'editar_valor', entidadId: String(id) })

    await liquidaciones.oficializarSimulacion(id)
    expect(await repoLiquidaciones.obtenerLiquidacion(id)).toMatchObject({ estado: 'oficial', version: 1, neto: 800_000 })
    expect(await repoLiquidaciones.pagosDeContrato(contratoAna)).toMatchObject([{ concepto: 'prima', valor: 800_000, origen: 'liquidacion', liquidacionId: id }])
    await expect(liquidaciones.editarValorLiquidacion(prima!.id, 1)).rejects.toThrow(/Solo se pueden cambiar las simulaciones/)
  })

  it('si los datos cambiaron, recalcula conservando lo editado y pide revisar', async () => {
    const id = await liquidaciones.guardarLiquidacion(solicitud(), 'simulacion')
    const [prima] = await repoLiquidaciones.lineasDeLiquidacion(id)
    await liquidaciones.editarValorLiquidacion(prima!.id, 800_000)
    await liquidaciones.registrarPago({ contratoId: contratoAna, concepto: 'prima', desde: '2025-01-01', hasta: '2025-06-30', valor: 100_000, dias: null, fechaPago: null, nota: null })

    await expect(liquidaciones.oficializarSimulacion(id)).rejects.toThrow(/Los datos cambiaron/)
    const [recalculada] = await repoLiquidaciones.lineasDeLiquidacion(id)
    expect(recalculada).toMatchObject({ valor: 800_000, valorCalculado: 711_750 })
    expect((await repoLiquidaciones.obtenerLiquidacion(id))!.estado).toBe('simulacion')

    await liquidaciones.oficializarSimulacion(id)
    expect((await repoLiquidaciones.obtenerLiquidacion(id))!.estado).toBe('oficial')
  })
})
