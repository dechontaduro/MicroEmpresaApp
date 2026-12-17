import { describe, expect, it, vi } from 'vitest'
import { crearBasePrueba } from './helpers/db-prueba'
import { encajar } from '@/modules/parametros/icono'

const contexto = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/core/db/drizzle', () => ({
  get db() {
    return contexto.db
  },
}))

const { guardarEmpresa, obtenerEmpresa } = await import('@/modules/parametros/repository')

const datos = { nombre: 'Biocafé', tipoDocumento: 'NIT', documento: '900', tipoPersona: 'natural', direccion: null, telefono: null, correo: null } as const

describe('ícono de la empresa', () => {
  it('encaja la imagen en el cuadrado sin deformarla', () => {
    expect(encajar(400, 200, 192)).toEqual({ x: 0, y: 48, w: 192, h: 96 })
    expect(encajar(100, 300, 192)).toEqual({ x: 64, y: 0, w: 64, h: 192 })
    expect(encajar(50, 50, 192)).toEqual({ x: 0, y: 0, w: 192, h: 192 })
  })

  it('se guarda en la base, se conserva al guardar otros datos y se puede quitar', async () => {
    contexto.db = (await crearBasePrueba()).db
    const logo = 'data:image/png;base64,iVBORw0KGgo='
    await guardarEmpresa({ ...datos, logo })
    expect((await obtenerEmpresa())?.logo).toBe(logo)
    // Guardar sin indicar el ícono (p. ej. desde otra pantalla) no lo borra.
    await guardarEmpresa({ ...datos, nombre: 'Biocafé SAS' })
    expect(await obtenerEmpresa()).toMatchObject({ nombre: 'Biocafé SAS', logo })
    await guardarEmpresa({ ...datos, logo: null })
    expect((await obtenerEmpresa())?.logo).toBeNull()
  })
})
