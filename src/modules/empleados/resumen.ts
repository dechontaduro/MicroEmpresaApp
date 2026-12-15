import { hoyIso } from '@/core/utils/fechas'
import { estadoContrato, salarioEnFecha, type ContratoConSalarios, type EstadoContrato } from '@/modules/contratacion/reglas'
import type { Empleado } from './schema'

export interface ResumenEmpleado {
  empleado: Empleado
  /** Contrato vigente, futuro o, si no hay, el último. */
  contrato: ContratoConSalarios | null
  estado: EstadoContrato | 'sin_contrato'
  salario: number | null
}

/** Combina cada empleado con su contrato más relevante para la lista. */
export function resumirEmpleados(empleados: Empleado[], contratos: ContratoConSalarios[], hoy = hoyIso()): ResumenEmpleado[] {
  return empleados.map((empleado) => {
    const propios = contratos.filter((c) => c.empleadoId === empleado.id).sort((a, b) => b.fechaIngreso.localeCompare(a.fechaIngreso))
    const contrato = propios.find((c) => estadoContrato(c, hoy) !== 'retirado') ?? propios[0] ?? null
    if (!contrato) return { empleado, contrato: null, estado: 'sin_contrato', salario: null }
    const estado = estadoContrato(contrato, hoy)
    const fecha = estado === 'retirado' ? contrato.fechaRetiro! : estado === 'futuro' ? contrato.fechaIngreso : hoy
    return { empleado, contrato, estado, salario: salarioEnFecha(contrato.salarios, fecha)?.valor ?? null }
  })
}
