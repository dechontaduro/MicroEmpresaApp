import { desc } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import { auditoria } from './schema'

export interface Actor {
  id: number
  usuario: string
}

/** Quién está usando la app; lo fija el store de sesión. */
let actorActual: Actor | null = null

export function fijarActor(actor: Actor | null) {
  actorActual = actor
}

export interface EventoAuditoria {
  modulo: string
  accion: string
  entidad?: string
  entidadId?: string | number
  detalle?: Record<string, unknown>
  /** Por defecto, el usuario con sesión iniciada. */
  actor?: Actor | null
}

/** Registra una acción. Nunca debe incluir claves ni datos sensibles en el detalle. */
export async function registrarAuditoria(evento: EventoAuditoria) {
  const actor = evento.actor === undefined ? actorActual : evento.actor
  await db.insert(auditoria).values({
    fecha: ahoraIso(),
    usuarioId: actor?.id ?? null,
    usuario: actor?.usuario ?? null,
    modulo: evento.modulo,
    accion: evento.accion,
    entidad: evento.entidad ?? null,
    entidadId: evento.entidadId === undefined ? null : String(evento.entidadId),
    detalle: evento.detalle ?? null,
  })
}

export async function listarAuditoria(limite = 200) {
  return db.select().from(auditoria).orderBy(desc(auditoria.id)).limit(limite).all()
}
