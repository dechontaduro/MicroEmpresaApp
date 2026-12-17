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
const novedades = await import('@/modules/novedades/servicio')
const nomina = await import('@/modules/nomina/servicio')
const repoNomina = await import('@/modules/nomina/repository')
const liquidaciones = await import('@/modules/liquidaciones/servicio')
const repoLiquidaciones = await import('@/modules/liquidaciones/repository')
const provisiones = await import('@/modules/nomina/provisiones')
const { guardarEmpresa, guardarParametros, plantillaNuevoAnio } = await import('@/modules/parametros/repository')

function empleado(documento: string, nombres = 'Ana'): DatosEmpleado {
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

beforeEach(async () => {
  contexto.db = (await crearBasePrueba()).db
  await guardarParametros({ ...(await plantillaNuevoAnio('juridica')), anio: 2025, smmlv: 1_423_500, auxilioTransporte: 200_000, aplicaExoneracion114: true })
  ;({ contratoId: contratoAna } = await contratacion.incorporarEmpleado(empleado('1001'), { condiciones: condiciones(), salarioInicial: 1_423_500 }))
})

describe('nómina del mes', () => {
  it('genera el borrador con el motor y guarda cada línea', async () => {
    const id = await nomina.generarNomina(2025, 3)
    const [fila] = await repoNomina.empleadosDeNomina(id)
    // Mismo resultado que el caso 1 del motor.
    expect(fila).toMatchObject({ nombre: 'Ana Prueba', devengado: 1_623_500, deducciones: 113_880, neto: 1_509_620, aportesEmpleador: 235_420, error: null })
    const lineas = await repoNomina.lineasDeEmpleados([fila!.id])
    expect(lineas.map((l) => l.concepto)).toContain('auxilio_transporte')
    await expect(nomina.generarNomina(2025, 3)).rejects.toThrow(/Ya existe/)
  })

  it('exige los parámetros del año', async () => {
    await expect(nomina.generarNomina(2024, 12)).rejects.toThrow(/parámetros de 2024/)
  })

  it('la jornada por días queda pendiente hasta indicar los días trabajados', async () => {
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('2002', 'Beto'), {
      condiciones: condiciones({ jornada: 'por_dias', diasSemana: 3, periodicidadPago: 'quincenal' }),
      salarioInicial: 60_000,
    })
    const id = await nomina.generarNomina(2025, 3)
    let beto = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(beto.error).toMatch(/días trabajados/)
    await expect(nomina.cerrarNomina(id, null)).rejects.toThrow(/Beto Prueba/)

    await nomina.recalcularNomina(id, { [contratoId]: 12 })
    beto = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(beto).toMatchObject({ error: null, diasLaborados: 12, devengado: 720_000 + 80_000 })
    // Quincenal: la primera quincena es la mitad de salario + auxilio.
    expect(beto.pagoPrimeraQuincena).toBe(400_000)
    // Al recalcular sin cambios se conservan los días digitados.
    await nomina.recalcularNomina(id)
    expect((await repoNomina.obtenerEmpleadoNomina(id, contratoId))!.diasLaborados).toBe(12)
  })

  it('las novedades entran al cálculo', async () => {
    await novedades.crearNovedad({ contratoId: contratoAna, tipo: 'incapacidad_general', fechaInicio: '2025-03-10', fechaFin: '2025-03-14', diasPrevios: null, nota: null })
    const id = await nomina.generarNomina(2025, 3)
    const [fila] = await repoNomina.empleadosDeNomina(id)
    const conceptos = (await repoNomina.lineasDeEmpleados([fila!.id])).map((l) => l.concepto)
    expect(conceptos).toEqual(expect.arrayContaining(['incapacidad_general_empleador', 'incapacidad_general_eps']))
    expect(fila!.dias).toMatchObject({ laborados: 25, incapacidad: 5 })
  })

  it('cerrar recalcula y pide revisar si los datos cambiaron', async () => {
    const id = await nomina.generarNomina(2025, 3)
    await novedades.crearNovedad({ contratoId: contratoAna, tipo: 'licencia_no_remunerada', fechaInicio: '2025-03-03', fechaFin: '2025-03-04', diasPrevios: null, nota: null })
    await expect(nomina.cerrarNomina(id, null)).rejects.toThrow(/cambiaron/)
    // La segunda vez ya está recalculada y cierra.
    await nomina.cerrarNomina(id, null)
    expect((await repoNomina.obtenerNomina(id))!.estado).toBe('cerrada')
  })

  it('una nómina cerrada no se recalcula ni se borra; se puede reabrir', async () => {
    const id = await nomina.generarNomina(2025, 3)
    await nomina.cerrarNomina(id, null)
    await expect(nomina.recalcularNomina(id)).rejects.toThrow(/cerrada/)
    await expect(nomina.eliminarNomina(id)).rejects.toThrow(/cerrada/)
    await nomina.reabrirNomina(id)
    await nomina.eliminarNomina(id)
    expect(await repoNomina.listarNominas()).toEqual([])
  })
})

describe('bloqueo de meses cerrados', () => {
  beforeEach(async () => {
    const id = await nomina.generarNomina(2025, 3)
    await nomina.cerrarNomina(id, null)
  })

  it('no deja crear, editar ni borrar novedades que toquen el mes cerrado', async () => {
    await expect(
      novedades.crearNovedad({ contratoId: contratoAna, tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-03-28', fechaFin: '2025-04-05', diasPrevios: null, nota: null }),
    ).rejects.toThrow(/marzo 2025 está cerrada/)
    const abril = await novedades.crearNovedad({ contratoId: contratoAna, tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-04-01', fechaFin: '2025-04-05', diasPrevios: null, nota: null })
    await expect(
      novedades.editarNovedad(abril, { contratoId: contratoAna, tipo: 'vacaciones_disfrutadas', fechaInicio: '2025-03-31', fechaFin: '2025-04-05', diasPrevios: null, nota: null }),
    ).rejects.toThrow(/cerrada/)
    await novedades.eliminarNovedad(abril)
  })

  it('no deja cambiar salarios, retiros ni condiciones que afecten el mes cerrado', async () => {
    await expect(contratacion.ajustarSalario(contratoAna, { vigenteDesde: '2025-03-15', valor: 1_500_000, motivo: 'otro' })).rejects.toThrow(/cerrada/)
    await expect(contratacion.registrarRetiro(contratoAna, { fecha: '2025-03-20', motivo: 'renuncia' })).rejects.toThrow(/cerrada/)
    await contratacion.ajustarSalario(contratoAna, { vigenteDesde: '2025-04-01', valor: 1_500_000, motivo: 'otro' })
    await expect(contratacion.editarContrato(contratoAna, condiciones({ aportaSalud: false }), 1_423_500)).rejects.toThrow(/cerrada/)
    // Cambios que no alteran el cálculo sí se permiten.
    await contratacion.editarContrato(contratoAna, condiciones({ eps: 'Sura', cargo: 'Auxiliar contable' }), 1_423_500)
    await expect(contratacion.eliminarContrato(contratoAna)).rejects.toThrow(/cerrada/)
  })

  it('no deja agregar contratos dentro de un mes cerrado', async () => {
    await expect(
      contratacion.incorporarEmpleado(empleado('3003', 'Caro'), { condiciones: condiciones({ fechaIngreso: '2025-02-01' }), salarioInicial: 1_423_500 }),
    ).rejects.toThrow(/cerrada/)
    await contratacion.incorporarEmpleado(empleado('3003', 'Caro'), { condiciones: condiciones({ fechaIngreso: '2025-04-01' }), salarioInicial: 1_423_500 })
  })
})

describe('novedades', () => {
  it('valida fechas dentro del contrato y que no se crucen', async () => {
    const base = { contratoId: contratoAna, tipo: 'vacaciones_disfrutadas' as const, diasPrevios: null, nota: null }
    await expect(novedades.crearNovedad({ ...base, fechaInicio: '2024-12-20', fechaFin: '2025-01-05' })).rejects.toThrow(/antes del ingreso/)
    await novedades.crearNovedad({ ...base, fechaInicio: '2025-05-01', fechaFin: '2025-05-10' })
    await expect(novedades.crearNovedad({ ...base, tipo: 'licencia_remunerada', fechaInicio: '2025-05-10', fechaFin: '2025-05-11' })).rejects.toThrow(/Se cruza/)
    await expect(contratacion.registrarRetiro(contratoAna, { fecha: '2025-05-05', motivo: 'renuncia' })).rejects.toThrow(/después de la fecha de retiro/)
  })

  it('los días previos solo se guardan en incapacidades', async () => {
    const id = await novedades.crearNovedad({ contratoId: contratoAna, tipo: 'licencia_remunerada', fechaInicio: '2025-06-02', fechaFin: '2025-06-02', diasPrevios: 5, nota: ' ' })
    const { obtenerNovedad } = await import('@/modules/novedades/repository')
    expect(await obtenerNovedad(id)).toMatchObject({ diasPrevios: null, nota: null })
  })
})

describe('pagos por quincena', () => {
  it('propone las fechas de pago y deja cambiarlas, aun con la nómina cerrada', async () => {
    const id = await nomina.generarNomina(2025, 2)
    expect(await repoNomina.obtenerNomina(id)).toMatchObject({ fechaPagoPrimera: '2025-02-15', fechaPagoSegunda: '2025-02-28', primeraPagada: false })
    await nomina.cerrarNomina(id, null)
    await nomina.cambiarFechaPago(id, 'segunda', '2025-03-01')
    await expect(nomina.cambiarFechaPago(id, 'primera', '15/02/2025')).rejects.toThrow(/fecha de pago válida/)
    const n = (await repoNomina.obtenerNomina(id))!
    expect(nomina.fechaPago(n, 'segunda')).toBe('2025-03-01')
    expect(nomina.fechaPago({ ...n, fechaPagoPrimera: null }, 'primera')).toBe('2025-02-15')
  })

  it('con la primera quincena pagada, su valor queda fijo y la diferencia va a la segunda', async () => {
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('3003', 'Caro'), {
      condiciones: condiciones({ periodicidadPago: 'quincenal' }),
      salarioInicial: 1_423_500,
    })
    const id = await nomina.generarNomina(2025, 3)
    let caro = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    // Mitad de salario y auxilio: (1.423.500 + 200.000) / 2
    expect(caro.pagoPrimeraQuincena).toBe(811_750)
    expect(caro.auxilioPrimeraQuincena).toBe(100_000)

    await nomina.marcarPrimeraPagada(id, true)
    // Una incapacidad registrada después baja el neto, pero lo pagado no cambia.
    await novedades.crearNovedad({ contratoId, tipo: 'incapacidad_general', fechaInicio: '2025-03-03', fechaFin: '2025-03-07', diasPrevios: null, nota: null })
    await nomina.recalcularNomina(id)
    caro = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(caro.pagoPrimeraQuincena).toBe(811_750)
    expect(caro.neto).toBeLessThan(1_509_620)

    // Desmarcada, se vuelve a calcular.
    await nomina.marcarPrimeraPagada(id, false)
    await nomina.recalcularNomina(id)
    caro = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(caro.pagoPrimeraQuincena).toBeLessThan(811_750)
  })

  it('si la empresa paga el auxilio en la segunda quincena, la primera es solo media quincena de salario', async () => {
    await guardarEmpresa({ nombre: 'Prueba', tipoDocumento: 'NIT', documento: '900', tipoPersona: 'natural', direccion: null, telefono: null, correo: null, auxilioPrimeraQuincena: false })
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('5005', 'Eva'), {
      condiciones: condiciones({ periodicidadPago: 'quincenal' }),
      salarioInicial: 1_423_500,
    })
    const id = await nomina.generarNomina(2025, 3)
    const eva = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(eva.pagoPrimeraQuincena).toBe(711_750)
    expect(eva.auxilioPrimeraQuincena).toBe(0)
    // La segunda recibe todo el auxilio: neto − salario de la primera.
    expect(nomina.montoQuincena(eva, 'segunda')).toBe(eva.neto - 711_750)
  })

  it('avisa si lo pagado en la primera supera el neto del mes', async () => {
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('4004', 'Dani'), {
      condiciones: condiciones({ periodicidadPago: 'quincenal' }),
      salarioInicial: 1_423_500,
    })
    const id = await nomina.generarNomina(2025, 3)
    await nomina.marcarPrimeraPagada(id, true)
    await novedades.crearNovedad({ contratoId, tipo: 'licencia_no_remunerada', fechaInicio: '2025-03-10', fechaFin: '2025-03-31', diasPrevios: null, nota: null })
    await nomina.recalcularNomina(id)
    const dani = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    expect(dani.neto).toBeLessThan(dani.pagoPrimeraQuincena)
    expect(dani.avisos.join(' ')).toMatch(/segunda quincena queda en negativo/)
  })
})

describe('prima en la nómina de junio y diciembre', () => {
  // Ana: desde el 1 ene 2025, salario mínimo 1.423.500 + auxilio 200.000.
  // Prima del 1.er semestre: 1.623.500 × 180 / 360 = 811.750.
  it('la nómina de junio incluye la prima como devengo, sin cambiar los aportes', async () => {
    const id = await nomina.generarNomina(2025, 6)
    expect((await repoNomina.obtenerNomina(id))!.incluyePrima).toBe(true)
    const ana = (await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!
    const lineas = await repoNomina.lineasDeEmpleados([ana.id])
    const prima = lineas.find((l) => l.tipo === 'devengo' && l.concepto === 'prima')!
    expect(prima.valor).toBe(811_750)
    expect(ana).toMatchObject({ devengado: 1_623_500 + 811_750, neto: 1_509_620 + 811_750, aportesEmpleador: 235_420 })

    await nomina.incluirPrima(id, false)
    const sinPrima = (await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!
    expect(sinPrima).toMatchObject({ devengado: 1_623_500, neto: 1_509_620, aportesEmpleador: 235_420 })
    // En otros meses no aplica.
    const marzo = await nomina.generarNomina(2025, 3)
    await expect(nomina.incluirPrima(marzo, true)).rejects.toThrow(/junio o de diciembre/)
  })

  it('al cerrar queda registrada como pagada; al reabrir se quita', async () => {
    const id = await nomina.generarNomina(2025, 6)
    await nomina.cerrarNomina(id, null)
    const pagos = await repoLiquidaciones.pagosDeContrato(contratoAna)
    expect(pagos).toMatchObject([{ concepto: 'prima', origen: 'nomina', nominaId: id, desde: '2025-01-01', hasta: '2025-06-30', valor: 811_750, fechaPago: '2025-06-30' }])

    // Una liquidación del semestre ya no la vuelve a pagar.
    const sim = await liquidaciones.simularLiquidacion({ contratoId: contratoAna, tipo: 'parcial', desde: '2025-01-01', hasta: '2025-06-30', incluir: ['prima'] })
    expect(sim.resultado.lineas.find((l) => l.concepto === 'prima')!.valor).toBe(0)
    await expect(liquidaciones.eliminarPago(pagos[0]!.id)).rejects.toThrow(/reabrir esa nómina/)

    await nomina.cambiarFechaPago(id, 'segunda', '2025-06-27')
    expect((await repoLiquidaciones.pagosDeContrato(contratoAna))[0]!.fechaPago).toBe('2025-06-27')

    await nomina.reabrirNomina(id)
    expect(await repoLiquidaciones.pagosDeContrato(contratoAna)).toHaveLength(0)
  })

  it('las provisiones del año suman las nóminas y restan lo pagado', async () => {
    for (let mes = 1; mes <= 5; mes++) await nomina.generarNomina(2025, mes)
    const junio = await nomina.generarNomina(2025, 6)
    await nomina.cerrarNomina(junio, null)

    const p = await provisiones.provisionesDelAnio(2025)
    expect(p.meses.map((m) => m.mes)).toEqual([1, 2, 3, 4, 5, 6])
    expect(p.meses.filter((m) => m.estado === 'borrador')).toHaveLength(5)
    const ana = p.empleados.find((e) => e.contratoId === contratoAna)!
    const lineaJunio = async (concepto: string) => {
      const fila = (await repoNomina.obtenerEmpleadoNomina(junio, contratoAna))!
      return (await repoNomina.lineasDeEmpleados([fila.id])).find((l) => l.tipo === 'provision' && l.concepto === concepto)!.valor
    }
    // Mismo salario todo el semestre: seis veces la provisión de junio.
    expect(ana.conceptos.prima).toEqual({ provisionado: 6 * (await lineaJunio('prima')), pagado: 811_750 })
    expect(ana.conceptos.vacaciones.provisionado).toBe(6 * (await lineaJunio('vacaciones_provision')))
    expect(ana.conceptos.cesantias.pagado).toBe(0)
    expect(p.totales.prima.pagado).toBe(811_750)
    // Otro año sin nóminas queda vacío.
    expect(await provisiones.provisionesDelAnio(2024)).toMatchObject({ meses: [], empleados: [] })
  })

  it('descuenta la prima que ya se pagó del semestre', async () => {
    await liquidaciones.registrarPago({ contratoId: contratoAna, concepto: 'prima', desde: '2025-01-01', hasta: '2025-06-30', valor: 300_000, dias: null, fechaPago: '2025-06-10', nota: null })
    const id = await nomina.generarNomina(2025, 6)
    const ana = (await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!
    const prima = (await repoNomina.lineasDeEmpleados([ana.id])).find((l) => l.tipo === 'devengo' && l.concepto === 'prima')!
    expect(prima.valor).toBe(511_750)
    expect(prima.explicacion).toMatch(/300\.000 ya pagado/)

    // Si ya se pagó toda, no hay línea de prima y queda un aviso.
    await liquidaciones.registrarPago({ contratoId: contratoAna, concepto: 'prima', desde: '2025-01-01', hasta: '2025-06-30', valor: 511_750, dias: null, fechaPago: '2025-06-12', nota: null })
    await nomina.recalcularNomina(id)
    const despues = (await repoNomina.obtenerEmpleadoNomina(id, contratoAna))!
    expect((await repoNomina.lineasDeEmpleados([despues.id])).some((l) => l.tipo === 'devengo' && l.concepto === 'prima')).toBe(false)
    expect(despues.avisos.join(' ')).toMatch(/ya estaba pagada \(\$\s?811\.750\)/)
  })

  it('quien ingresó en el semestre recibe la proporción', async () => {
    const { contratoId } = await contratacion.incorporarEmpleado(empleado('6006', 'Fer'), {
      condiciones: condiciones({ fechaIngreso: '2025-04-01', periodicidadPago: 'quincenal' }),
      salarioInicial: 1_423_500,
    })
    const id = await nomina.generarNomina(2025, 6)
    const fer = (await repoNomina.obtenerEmpleadoNomina(id, contratoId))!
    // 1.623.500 × 90 / 360 = 405.875, en la segunda quincena.
    const prima = (await repoNomina.lineasDeEmpleados([fer.id])).find((l) => l.tipo === 'devengo' && l.concepto === 'prima')!
    expect(prima.valor).toBe(405_875)
    expect(nomina.montoQuincena(fer, 'segunda')).toBe(fer.neto - fer.pagoPrimeraQuincena)
    expect(fer.pagoPrimeraQuincena).toBe(811_750)
  })
})

describe('agrupar provisiones', () => {
  it('suma por empleado y concepto, une vacaciones y usa el nombre más reciente', () => {
    const r = provisiones.agruparProvisiones(
      [
        { contratoId: 1, nombre: 'Ana', mes: 1, concepto: 'prima', valor: 100 },
        { contratoId: 1, nombre: 'Ana María', mes: 2, concepto: 'prima', valor: 100 },
        { contratoId: 1, nombre: 'Ana', mes: 1, concepto: 'vacaciones_provision', valor: 40 },
        { contratoId: 2, nombre: 'Beto', mes: 1, concepto: 'cesantias', valor: 50 },
      ],
      [
        { contratoId: 1, concepto: 'prima', valor: 150 },
        { contratoId: 1, concepto: 'vacaciones', valor: 10 },
        // De alguien sin provisiones en el año: no se cuenta.
        { contratoId: 9, concepto: 'prima', valor: 999 },
      ],
    )
    expect(r.empleados.map((e) => e.nombre)).toEqual(['Ana María', 'Beto'])
    expect(r.empleados[0]!.conceptos.prima).toEqual({ provisionado: 200, pagado: 150 })
    expect(r.empleados[0]!.conceptos.vacaciones).toEqual({ provisionado: 40, pagado: 10 })
    expect(r.totales.prima).toEqual({ provisionado: 200, pagado: 150 })
    expect(provisiones.totalProvisionado(r.totales)).toBe(290)
    expect(provisiones.totalPagado(r.totales)).toBe(160)
  })
})
