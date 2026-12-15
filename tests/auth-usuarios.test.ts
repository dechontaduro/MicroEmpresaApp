import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'

// Los repositorios importan `db` de este módulo: se reemplaza por una base en memoria.
const contexto = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/core/db/drizzle', () => ({
  get db() {
    return contexto.db
  },
}))

const { cambiarClave, crearBaseNueva, ingresar } = await import('@/modules/auth/servicio')
const { crearUsuario, editarUsuario, restablecerClave, desbloquearUsuario } = await import('@/modules/usuarios/servicio')
const { listarAuditoria } = await import('@/modules/auditoria/repository')
const { obtenerEmpresa } = await import('@/modules/parametros/repository')
const { ID_ROL_ADMIN } = await import('@/modules/usuarios/schema')

const EMPRESA = { nombre: 'Empresa Prueba', tipoDocumento: 'NIT' as const, documento: '900000001', tipoPersona: 'juridica' as const }
const ADMIN = { nombre: 'Administrador', usuario: 'Admin', clave: 'clave2026' }

let idAdmin: number

beforeEach(async () => {
  contexto.db = (await crearBasePrueba()).db
  idAdmin = await crearBaseNueva({ empresa: EMPRESA, admin: ADMIN })
})

describe('primer arranque', () => {
  it('crea la empresa y el administrador; no se puede repetir', async () => {
    expect((await obtenerEmpresa())?.nombre).toBe('Empresa Prueba')
    await expect(crearBaseNueva({ empresa: EMPRESA, admin: { ...ADMIN, usuario: 'otro' } })).rejects.toThrow('ya tiene usuarios')
  })
})

describe('ingreso', () => {
  it('ingresa con usuario sin importar mayúsculas y trae el rol', async () => {
    const r = await ingresar('ADMIN', 'clave2026')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.usuario.esAdmin).toBe(true)
      expect(r.usuario.rolNombre).toBe('Administrador')
    }
  })

  it('rechaza clave incorrecta y usuario inexistente con el mismo motivo', async () => {
    expect(await ingresar('admin', 'mala1234')).toEqual({ ok: false, motivo: 'credenciales' })
    expect(await ingresar('nadie', 'clave2026')).toEqual({ ok: false, motivo: 'credenciales' })
  })

  it('bloquea tras 5 intentos fallidos aunque luego use la clave correcta', async () => {
    const ahora = new Date('2026-03-01T10:00:00Z')
    for (let i = 0; i < 4; i++) expect((await ingresar('admin', 'mala1234', ahora)).ok).toBe(false)
    const quinto = await ingresar('admin', 'mala1234', ahora)
    expect(quinto).toMatchObject({ ok: false, motivo: 'bloqueado' })
    expect(await ingresar('admin', 'clave2026', ahora)).toMatchObject({ ok: false, motivo: 'bloqueado' })
    // Pasado el bloqueo vuelve a entrar.
    expect((await ingresar('admin', 'clave2026', new Date('2026-03-01T10:06:00Z'))).ok).toBe(true)
  })

  it('el administrador puede desbloquear', async () => {
    const ahora = new Date()
    for (let i = 0; i < 5; i++) await ingresar('admin', 'mala1234', ahora)
    await desbloquearUsuario(idAdmin)
    expect((await ingresar('admin', 'clave2026', ahora)).ok).toBe(true)
  })

  it('registra los ingresos en la auditoría sin guardar claves', async () => {
    await ingresar('admin', 'mala1234')
    await ingresar('admin', 'clave2026')
    const eventos = await listarAuditoria()
    expect(eventos.map((e) => e.accion)).toEqual(['ingreso', 'ingreso_fallido', 'crear_base', 'editar'])
    expect(JSON.stringify(eventos)).not.toContain('clave2026')
    expect(JSON.stringify(eventos)).not.toContain('mala1234')
  })
})

describe('usuarios', () => {
  it('un usuario nuevo debe cambiar su clave temporal', async () => {
    await crearUsuario({ nombre: 'Ana', usuario: 'ana', rolId: ID_ROL_ADMIN, activo: true, claveTemporal: 'temporal1' })
    const r = await ingresar('ana', 'temporal1')
    expect(r.ok && r.usuario.debeCambiarClave).toBe(true)
    if (!r.ok) return
    await cambiarClave(r.usuario.id, 'temporal1', 'definitiva2')
    const r2 = await ingresar('ana', 'definitiva2')
    expect(r2.ok && r2.usuario.debeCambiarClave).toBe(false)
  })

  it('no permite usuarios repetidos', async () => {
    await expect(
      crearUsuario({ nombre: 'Otro', usuario: 'ADMIN', rolId: ID_ROL_ADMIN, activo: true, claveTemporal: 'temporal1' }),
    ).rejects.toThrow('Ya existe')
  })

  it('cambiar clave exige la clave actual', async () => {
    await expect(cambiarClave(idAdmin, 'mala1234', 'nueva2026')).rejects.toThrow('actual no es correcta')
  })

  it('no permite desactivarse a sí mismo ni dejar la empresa sin administrador', async () => {
    const base = { nombre: 'Administrador', usuario: 'admin', rolId: ID_ROL_ADMIN }
    await expect(editarUsuario(idAdmin, { ...base, activo: false }, idAdmin)).rejects.toThrow('propio usuario')

    const idAna = await crearUsuario({ nombre: 'Ana', usuario: 'ana', rolId: ID_ROL_ADMIN, activo: true, claveTemporal: 'temporal1' })
    // Con dos administradores, Ana puede desactivar al primero.
    await editarUsuario(idAdmin, { ...base, activo: false }, idAna)
    // Ahora Ana es la única: nadie puede quitarle el rol de administrador.
    await expect(
      editarUsuario(idAna, { nombre: 'Ana', usuario: 'ana', rolId: ID_ROL_ADMIN, activo: false }, idAdmin),
    ).rejects.toThrow('al menos un administrador')
  })

  it('un usuario inactivo no puede ingresar', async () => {
    const idAna = await crearUsuario({ nombre: 'Ana', usuario: 'ana', rolId: ID_ROL_ADMIN, activo: true, claveTemporal: 'temporal1' })
    await editarUsuario(idAna, { nombre: 'Ana', usuario: 'ana', rolId: ID_ROL_ADMIN, activo: false }, idAdmin)
    expect(await ingresar('ana', 'temporal1')).toEqual({ ok: false, motivo: 'inactivo' })
  })

  it('restablecer la clave obliga a cambiarla', async () => {
    await restablecerClave(idAdmin, 'temporal9')
    const r = await ingresar('admin', 'temporal9')
    expect(r.ok && r.usuario.debeCambiarClave).toBe(true)
  })
})

describe('robustez', () => {
  it('crea la base aunque falte el rol administrador', async () => {
    const { db, sqlite } = await crearBasePrueba()
    contexto.db = db
    sqlite.exec('DELETE FROM roles')
    await crearBaseNueva({ empresa: EMPRESA, admin: ADMIN })
    expect((await ingresar('admin', 'clave2026')).ok).toBe(true)
  })
})
