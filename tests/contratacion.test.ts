import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'
import {
  avisosSalario,
  construirHistorial,
  contratoQueSeCruza,
  estadoContrato,
  salarioEnFecha,
  validarCondiciones,
} from '@/modules/contratacion/reglas'
import type { CondicionesContrato } from '@/modules/contratacion/schema'
import type { DatosEmpleado } from '@/modules/empleados/schema'
import { describirDuracion, sumarDias } from '@/core/utils/fechas'

const contexto = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/core/db/drizzle', () => ({
  get db() {
    return contexto.db
  },
}))

const servicio = await import('@/modules/contratacion/servicio')
const repo = await import('@/modules/contratacion/repository')
const { editarEmpleado, eliminarEmpleado } = await import('@/modules/empleados/servicio')
const { listarEmpleados } = await import('@/modules/empleados/repository')
const { listarAuditoria } = await import('@/modules/auditoria/repository')
const { guardarParametros, plantillaNuevoAnio } = await import('@/modules/parametros/repository')

const EMPLEADO: DatosEmpleado = {
  tipoDocumento: 'CC',
  documento: '1020304050',
  nombres: ' Ana  María ',
  apellidos: 'Gómez',
  fechaNacimiento: '1990-05-10',
  telefono: '',
  correo: 'ANA@correo.co',
  direccion: null,
  banco: null,
  tipoCuenta: null,
  numeroCuenta: null,
  notas: null,
}

function condiciones(cambios: Partial<CondicionesContrato> = {}): CondicionesContrato {
  return {
    fechaIngreso: '2023-02-01',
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

beforeEach(async () => {
  contexto.db = (await crearBasePrueba()).db
})

describe('reglas de contratación', () => {
  it('salario vigente en una fecha', () => {
    const s = [{ vigenteDesde: '2024-01-01' }, { vigenteDesde: '2023-02-01' }, { vigenteDesde: '2024-06-15' }]
    expect(salarioEnFecha(s, '2023-01-31')).toBeNull()
    expect(salarioEnFecha(s, '2023-12-31')?.vigenteDesde).toBe('2023-02-01')
    expect(salarioEnFecha(s, '2024-06-14')?.vigenteDesde).toBe('2024-01-01')
    expect(salarioEnFecha(s, '2024-06-15')?.vigenteDesde).toBe('2024-06-15')
  })

  it('detecta períodos que se cruzan, incluidos los vigentes', () => {
    const otros = [
      { id: 1, fechaIngreso: '2022-01-01', fechaRetiro: '2022-12-31' },
      { id: 2, fechaIngreso: '2024-03-01', fechaRetiro: null },
    ]
    expect(contratoQueSeCruza({ fechaIngreso: '2023-01-01', fechaRetiro: '2024-02-29' }, otros)).toBeNull()
    expect(contratoQueSeCruza({ fechaIngreso: '2022-12-31', fechaRetiro: '2023-01-10' }, otros)?.id).toBe(1)
    expect(contratoQueSeCruza({ fechaIngreso: '2023-01-01', fechaRetiro: null }, otros)?.id).toBe(2)
    expect(contratoQueSeCruza({ fechaIngreso: '2024-05-01', fechaRetiro: null }, otros, 2)).toBeNull()
  })

  it('valida las condiciones según jornada y tipo de contrato', () => {
    expect(validarCondiciones(condiciones())).toEqual([])
    expect(validarCondiciones(condiciones({ tipoContrato: 'fijo' }))[0]).toMatch(/terminación pactada/)
    expect(validarCondiciones(condiciones({ jornada: 'por_dias', diasSemana: null }))[0]).toMatch(/días a la semana/)
    expect(validarCondiciones(condiciones({ modalidadCotizacion: 'por_semanas' }))[0]).toMatch(/tiempo parcial/)
  })

  it('avisa si el salario queda por debajo del mínimo proporcional', () => {
    const completa = { jornada: 'completa' as const, modalidadCotizacion: 'mensual' as const, diasSemana: null }
    expect(avisosSalario(1_423_500, completa, 1_423_500, 2025)).toEqual([])
    expect(avisosSalario(1_400_000, completa, 1_423_500, 2025)[0]).toMatch(/salario mínimo/)
    expect(avisosSalario(711_750, { ...completa, jornada: 'medio_tiempo' }, 1_423_500, 2025)).toEqual([])
    expect(avisosSalario(40_000, { ...completa, jornada: 'por_dias', diasSemana: 2 }, 1_423_500, 2025)[0]).toMatch(/valor día/)
    expect(avisosSalario(1_000_000, completa, null, 2019)[0]).toMatch(/No hay parámetros/)
  })

  it('estado del contrato y duración', () => {
    expect(estadoContrato({ fechaIngreso: '2025-01-01', fechaRetiro: null }, '2025-06-01')).toBe('vigente')
    expect(estadoContrato({ fechaIngreso: '2025-01-01', fechaRetiro: '2025-05-31' }, '2025-06-01')).toBe('retirado')
    expect(estadoContrato({ fechaIngreso: '2025-07-01', fechaRetiro: null }, '2025-06-01')).toBe('futuro')
    expect(describirDuracion('2023-02-01', '2024-04-30')).toBe('1 año, 3 meses')
    expect(describirDuracion('2025-01-10', '2025-01-24')).toBe('15 días')
    expect(sumarDias('2024-02-28', 1)).toBe('2024-02-29')
  })
})

describe('incorporación y contratos', () => {
  it('criterio de la fase: un empleado con 2 contratos y 3 salarios muestra su historial correcto', async () => {
    const { empleadoId, contratoId } = await servicio.incorporarEmpleado(EMPLEADO, {
      condiciones: condiciones(),
      salarioInicial: 1_160_000,
    })
    await servicio.ajustarSalario(contratoId, { vigenteDesde: '2024-01-01', valor: 1_300_000, motivo: 'ajuste_anual' })
    await servicio.registrarRetiro(contratoId, { fecha: '2024-04-30', motivo: 'renuncia' })
    const segundo = await servicio.crearContrato(empleadoId, {
      condiciones: condiciones({ fechaIngreso: '2025-03-01', cargo: 'Vendedora', jornada: 'por_dias', diasSemana: 3, modalidadCotizacion: 'por_semanas' }),
      salarioInicial: 60_000,
    })

    const contratos = await repo.contratosDeEmpleado(empleadoId)
    expect(contratos.map((c) => c.id)).toEqual([contratoId, segundo])
    expect(contratos.flatMap((c) => c.salarios)).toHaveLength(3)
    expect(contratos[1]!.salarios[0]).toMatchObject({ tipoSalario: 'diario', valor: 60_000, motivo: 'inicial' })

    const historial = construirHistorial(contratos, '2025-06-01')
    expect(historial.map((e) => [e.fecha, e.tipo])).toEqual([
      ['2025-03-01', 'reingreso'],
      ['2024-04-30', 'retiro'],
      ['2024-01-01', 'salario'],
      ['2023-02-01', 'ingreso'],
    ])
    expect(historial[2]!.detalle).toContain('+12,1 %')
    expect(historial[0]!.detalle).toContain('por día')
    expect(historial[1]!.detalle).toBe('Renuncia voluntaria')
  })

  it('normaliza los datos del empleado y registra la auditoría', async () => {
    await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    const [e] = await listarEmpleados()
    expect(e).toMatchObject({ nombres: 'Ana María', correo: 'ana@correo.co', telefono: null })
    const [evento] = await listarAuditoria()
    expect(evento).toMatchObject({ modulo: 'empleados', accion: 'incorporar', entidad: 'empleado' })
  })

  it('no permite dos empleados con el mismo documento', async () => {
    await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await expect(servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1 })).rejects.toThrow(/Reingreso/)
  })

  it('no deja nada a medias si falla la incorporación', async () => {
    // Fecha de retiro anterior al ingreso: falla la validación antes de guardar.
    await expect(
      servicio.incorporarEmpleado(EMPLEADO, {
        condiciones: condiciones(),
        salarioInicial: 1_160_000,
        retiro: { fecha: '2023-01-15', motivo: 'renuncia' },
      }),
    ).rejects.toThrow(/anterior al ingreso/)
    expect(await listarEmpleados()).toEqual([])
  })

  it('una transacción que falla se deshace por completo', async () => {
    const { enTransaccion } = await import('@/core/db/transaccion')
    const { insertarEmpleado } = await import('@/modules/empleados/repository')
    await expect(
      enTransaccion(async () => {
        await insertarEmpleado({ ...EMPLEADO, nombres: 'Temporal' })
        throw new Error('falla a mitad')
      }),
    ).rejects.toThrow('falla a mitad')
    expect(await listarEmpleados()).toEqual([])
  })

  it('reingreso: no se permite mientras el contrato anterior siga vigente', async () => {
    const { empleadoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await expect(
      servicio.crearContrato(empleadoId, { condiciones: condiciones({ fechaIngreso: '2025-01-01' }), salarioInicial: 1_423_500 }),
    ).rejects.toThrow(/Se cruza/)
  })

  it('permite cargar un contrato anterior ya terminado', async () => {
    const { empleadoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    const id = await servicio.crearContrato(empleadoId, {
      condiciones: condiciones({ fechaIngreso: '2021-03-01' }),
      salarioInicial: 908_526,
      retiro: { fecha: '2022-06-30', motivo: 'terminacion_contrato' },
    })
    const c = await repo.obtenerContrato(id)
    expect(c).toMatchObject({ fechaRetiro: '2022-06-30', motivoRetiro: 'terminacion_contrato' })
  })

  it('ajustes de salario: fechas dentro del contrato, sin repetir, y el inicial no se borra', async () => {
    const { contratoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await expect(servicio.ajustarSalario(contratoId, { vigenteDesde: '2023-01-01', valor: 1, motivo: 'otro' })).rejects.toThrow(/antes del ingreso/)
    await expect(servicio.ajustarSalario(contratoId, { vigenteDesde: '2023-02-01', valor: 1_200_000, motivo: 'otro' })).rejects.toThrow(/Ya hay un salario/)
    const ajuste = await servicio.ajustarSalario(contratoId, { vigenteDesde: '2024-01-01', valor: 1_300_000, motivo: 'ajuste_anual' })

    const c = (await repo.obtenerContrato(contratoId))!
    await expect(servicio.eliminarAjusteSalario(c.salarios[0]!.id, contratoId)).rejects.toThrow(/inicial no se puede borrar/)
    await servicio.eliminarAjusteSalario(ajuste, contratoId)
    expect((await repo.obtenerContrato(contratoId))!.salarios).toHaveLength(1)
  })

  it('retiro: no antes del último salario; se puede anular si no hay un contrato posterior', async () => {
    const { empleadoId, contratoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await servicio.ajustarSalario(contratoId, { vigenteDesde: '2024-01-01', valor: 1_300_000, motivo: 'ajuste_anual' })
    await expect(servicio.registrarRetiro(contratoId, { fecha: '2023-12-31', motivo: 'renuncia' })).rejects.toThrow(/después de la fecha de retiro/)
    await servicio.registrarRetiro(contratoId, { fecha: '2024-04-30', motivo: 'renuncia' })
    await expect(servicio.registrarRetiro(contratoId, { fecha: '2024-05-30', motivo: 'renuncia' })).rejects.toThrow(/ya tiene retiro/)

    await servicio.anularRetiro(contratoId)
    expect((await repo.obtenerContrato(contratoId))!.fechaRetiro).toBeNull()

    await servicio.registrarRetiro(contratoId, { fecha: '2024-04-30', motivo: 'renuncia' })
    await servicio.crearContrato(empleadoId, { condiciones: condiciones({ fechaIngreso: '2025-01-01' }), salarioInicial: 1_423_500 })
    await expect(servicio.anularRetiro(contratoId)).rejects.toThrow(/contrato posterior/)
  })

  it('editar el contrato mueve el salario inicial con la fecha de ingreso', async () => {
    const { contratoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await servicio.ajustarSalario(contratoId, { vigenteDesde: '2024-01-01', valor: 1_300_000, motivo: 'ajuste_anual' })
    await servicio.editarContrato(contratoId, condiciones({ fechaIngreso: '2023-01-16', cargo: 'Auxiliar contable' }), 1_200_000)
    const c = (await repo.obtenerContrato(contratoId))!
    expect(c.cargo).toBe('Auxiliar contable')
    expect(c.salarios[0]).toMatchObject({ vigenteDesde: '2023-01-16', valor: 1_200_000 })

    await expect(servicio.editarContrato(contratoId, condiciones({ fechaIngreso: '2024-02-01' }), 1_200_000)).rejects.toThrow(/ingreso debe ser anterior/)
    await expect(
      servicio.editarContrato(contratoId, condiciones({ jornada: 'por_dias', diasSemana: 2, fechaIngreso: '2023-01-16' }), 50_000),
    ).rejects.toThrow(/jornada por días/)
  })

  it('régimen subsidiado y periodicidad quedan guardados por contrato', async () => {
    const { contratoId } = await servicio.incorporarEmpleado(EMPLEADO, {
      condiciones: condiciones({ aportaSalud: false, periodicidadPago: 'quincenal', jornada: 'medio_tiempo', modalidadCotizacion: 'por_semanas' }),
      salarioInicial: 711_750,
    })
    expect(await repo.obtenerContrato(contratoId)).toMatchObject({
      aportaSalud: false,
      periodicidadPago: 'quincenal',
      modalidadCotizacion: 'por_semanas',
      diasSemana: null,
    })
  })

  it('revisarSalario usa los parámetros del año en que rige el salario', async () => {
    await guardarParametros({ ...(await plantillaNuevoAnio('juridica')), anio: 2025, smmlv: 1_423_500, auxilioTransporte: 200_000 })
    const completa = { jornada: 'completa' as const, modalidadCotizacion: 'mensual' as const, diasSemana: null }
    expect(await servicio.revisarSalario(1_000_000, '2025-03-01', completa)).toEqual([expect.stringMatching(/salario mínimo de 2025/)])
    expect(await servicio.revisarSalario(1_000_000, '2019-03-01', completa)).toEqual([expect.stringMatching(/año 2019/)])
  })
})

describe('empleados', () => {
  it('edita los datos personales sin repetir documento', async () => {
    const a = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    const b = await servicio.incorporarEmpleado({ ...EMPLEADO, documento: '999888777' }, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await expect(editarEmpleado(b.empleadoId, { ...EMPLEADO })).rejects.toThrow(/ya es de Ana María Gómez/)
    await editarEmpleado(a.empleadoId, { ...EMPLEADO, telefono: '3001234567' })
    expect((await listarEmpleados()).find((e) => e.id === a.empleadoId)?.telefono).toBe('3001234567')
  })

  it('solo borra empleados sin contratos', async () => {
    const { empleadoId, contratoId } = await servicio.incorporarEmpleado(EMPLEADO, { condiciones: condiciones(), salarioInicial: 1_160_000 })
    await expect(eliminarEmpleado(empleadoId)).rejects.toThrow(/tiene contratos/)
    await servicio.eliminarContrato(contratoId)
    await eliminarEmpleado(empleadoId)
    expect(await listarEmpleados()).toEqual([])
  })
})
