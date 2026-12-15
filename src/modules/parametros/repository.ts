import { desc, eq } from 'drizzle-orm'
import { db } from '@/core/db/drizzle'
import { ahoraIso } from '@/core/utils/fechas'
import { registrarAuditoria } from '@/modules/auditoria/repository'
import { empresa, parametrosAnuales, type NuevaEmpresa, type DatosParametrosAnio, type ParametrosAnio, type TipoPersona } from './schema'
import {
  exoneracionPorDefecto,
  FONDO_SOLIDARIDAD_BASE,
  PORCENTAJES_BASE,
  TARIFAS_ARL_BASE,
  VALORES_OFICIALES,
} from './valores-oficiales'

const ID_EMPRESA = 1

export async function obtenerEmpresa() {
  return (await db.select().from(empresa).where(eq(empresa.id, ID_EMPRESA)).get()) ?? null
}

export async function guardarEmpresa(datos: Omit<NuevaEmpresa, 'id' | 'actualizadoEn'>) {
  const fila = { ...datos, id: ID_EMPRESA, actualizadoEn: ahoraIso() }
  await db.insert(empresa).values(fila).onConflictDoUpdate({ target: empresa.id, set: fila })
  await registrarAuditoria({ modulo: 'parametros', accion: 'editar', entidad: 'empresa' })
}

export async function listarParametros(): Promise<ParametrosAnio[]> {
  return db.select().from(parametrosAnuales).orderBy(desc(parametrosAnuales.anio)).all()
}

export async function obtenerParametros(anio: number): Promise<ParametrosAnio | null> {
  return (await db.select().from(parametrosAnuales).where(eq(parametrosAnuales.anio, anio)).get()) ?? null
}

export async function guardarParametros(datos: DatosParametrosAnio, anioOriginal?: number) {
  const fila = { ...datos, actualizadoEn: ahoraIso() }
  if (anioOriginal !== undefined && anioOriginal !== datos.anio) {
    await db.update(parametrosAnuales).set(fila).where(eq(parametrosAnuales.anio, anioOriginal))
  } else {
    await db.insert(parametrosAnuales).values(fila).onConflictDoUpdate({ target: parametrosAnuales.anio, set: fila })
  }
  await registrarAuditoria({
    modulo: 'parametros',
    accion: anioOriginal === undefined ? 'crear' : 'editar',
    entidad: 'parametros_anio',
    entidadId: datos.anio,
    detalle: { smmlv: datos.smmlv, auxilioTransporte: datos.auxilioTransporte },
  })
}

export async function eliminarParametros(anio: number) {
  await db.delete(parametrosAnuales).where(eq(parametrosAnuales.anio, anio))
  await registrarAuditoria({ modulo: 'parametros', accion: 'eliminar', entidad: 'parametros_anio', entidadId: anio })
}

/** Valores sugeridos para un año nuevo: copia los porcentajes del año más reciente registrado. */
export async function plantillaNuevoAnio(tipoPersona?: TipoPersona): Promise<DatosParametrosAnio> {
  const [ultimo] = await listarParametros()
  const anio = ultimo ? Math.max(ultimo.anio + 1, new Date().getFullYear()) : new Date().getFullYear()
  const oficial = VALORES_OFICIALES.find((v) => v.anio === anio)
  if (ultimo) {
    const { actualizadoEn: _, notas: __, ...resto } = ultimo
    return { ...resto, anio, smmlv: oficial?.smmlv ?? 0, auxilioTransporte: oficial?.auxilioTransporte ?? 0 }
  }
  return {
    anio,
    smmlv: oficial?.smmlv ?? 0,
    auxilioTransporte: oficial?.auxilioTransporte ?? 0,
    ...PORCENTAJES_BASE,
    aplicaExoneracion114: exoneracionPorDefecto(tipoPersona),
    tarifasArl: { ...TARIFAS_ARL_BASE },
    fondoSolidaridad: FONDO_SOLIDARIDAD_BASE.map((t) => ({ ...t })),
    notas: null,
  }
}

/** Inserta los años oficiales elegidos que todavía no existan. Devuelve cuántos agregó. */
export async function precargarAniosOficiales(anios: number[], tipoPersona?: TipoPersona): Promise<number> {
  const existentes = new Set((await listarParametros()).map((p) => p.anio))
  const nuevos = VALORES_OFICIALES.filter((v) => anios.includes(v.anio) && !existentes.has(v.anio)).map((v) => ({
    ...v,
    ...PORCENTAJES_BASE,
    aplicaExoneracion114: exoneracionPorDefecto(tipoPersona),
    tarifasArl: { ...TARIFAS_ARL_BASE },
    fondoSolidaridad: FONDO_SOLIDARIDAD_BASE.map((t) => ({ ...t })),
    notas: 'Precargado con los valores oficiales. Verificar.',
    actualizadoEn: ahoraIso(),
  }))
  if (nuevos.length) {
    await db.insert(parametrosAnuales).values(nuevos)
    await registrarAuditoria({
      modulo: 'parametros',
      accion: 'precargar',
      entidad: 'parametros_anio',
      detalle: { anios: nuevos.map((n) => n.anio) },
    })
  }
  return nuevos.length
}
