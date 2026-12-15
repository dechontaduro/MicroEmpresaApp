import { asc, count, eq, inArray } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import type { ContratoConSalarios } from './reglas'
import {
  contratos,
  salariosContrato,
  type CondicionesContrato,
  type Contrato,
  type DatosSalario,
  type MotivoRetiro,
  type SalarioContrato,
  type TipoSalario,
} from './schema'

function agrupar(lista: Contrato[], salarios: SalarioContrato[]): ContratoConSalarios[] {
  return lista.map((c) => ({
    ...c,
    salarios: salarios.filter((s) => s.contratoId === c.id).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)),
  }))
}

/** Contratos de un empleado (del más antiguo al más reciente) con sus salarios. */
export async function contratosDeEmpleado(empleadoId: number): Promise<ContratoConSalarios[]> {
  const lista = await db
    .select()
    .from(contratos)
    .where(eq(contratos.empleadoId, empleadoId))
    .orderBy(asc(contratos.fechaIngreso))
    .all()
  if (!lista.length) return []
  const salarios = await db
    .select()
    .from(salariosContrato)
    .where(
      inArray(
        salariosContrato.contratoId,
        lista.map((c) => c.id),
      ),
    )
    .all()
  return agrupar(lista, salarios)
}

/** Todos los contratos con sus salarios (la empresa tiene pocos empleados). */
export async function todosLosContratos(): Promise<ContratoConSalarios[]> {
  const [lista, salarios] = await Promise.all([
    db.select().from(contratos).orderBy(asc(contratos.fechaIngreso)).all(),
    db.select().from(salariosContrato).all(),
  ])
  return agrupar(lista, salarios)
}

export async function obtenerContrato(id: number): Promise<ContratoConSalarios | null> {
  const c = await db.select().from(contratos).where(eq(contratos.id, id)).get()
  if (!c) return null
  const salarios = await db
    .select()
    .from(salariosContrato)
    .where(eq(salariosContrato.contratoId, id))
    .orderBy(asc(salariosContrato.vigenteDesde))
    .all()
  return { ...c, salarios }
}

export async function contarContratos(empleadoId: number): Promise<number> {
  const fila = await db.select({ n: count() }).from(contratos).where(eq(contratos.empleadoId, empleadoId)).get()
  return fila?.n ?? 0
}

export async function insertarContrato(empleadoId: number, c: CondicionesContrato): Promise<number> {
  const ahora = ahoraIso()
  const [fila] = await db
    .insert(contratos)
    .values({ ...c, empleadoId, creadoEn: ahora, actualizadoEn: ahora })
    .returning({ id: contratos.id })
  return fila!.id
}

export async function actualizarCondiciones(id: number, c: CondicionesContrato) {
  await db.update(contratos).set({ ...c, actualizadoEn: ahoraIso() }).where(eq(contratos.id, id))
}

export async function fijarRetiro(id: number, retiro: { fecha: string; motivo: MotivoRetiro } | null) {
  await db
    .update(contratos)
    .set({ fechaRetiro: retiro?.fecha ?? null, motivoRetiro: retiro?.motivo ?? null, actualizadoEn: ahoraIso() })
    .where(eq(contratos.id, id))
}

export async function borrarContrato(id: number) {
  await db.delete(contratos).where(eq(contratos.id, id))
}

export async function insertarSalario(contratoId: number, s: DatosSalario & { tipoSalario: TipoSalario }): Promise<number> {
  const [fila] = await db
    .insert(salariosContrato)
    .values({ ...s, nota: s.nota?.trim() || null, contratoId, creadoEn: ahoraIso() })
    .returning({ id: salariosContrato.id })
  return fila!.id
}

export async function actualizarSalario(id: number, cambios: Partial<Pick<SalarioContrato, 'vigenteDesde' | 'valor' | 'tipoSalario'>>) {
  await db.update(salariosContrato).set(cambios).where(eq(salariosContrato.id, id))
}

export async function borrarSalario(id: number) {
  await db.delete(salariosContrato).where(eq(salariosContrato.id, id))
}
