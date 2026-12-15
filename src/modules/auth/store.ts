import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { tienePermiso, type Accion } from '@/core/permisos'
import { fijarActor, registrarAuditoria } from '@/modules/auditoria/repository'
import { contarUsuarios } from '@/modules/usuarios/repository'
import { cargarUsuarioSesion, ingresar as ingresarServicio, type ResultadoIngreso, type UsuarioSesion } from './servicio'

const CLAVE_SESION = 'microempresa.sesion'
const DIAS_RECORDAR = 30
const HORAS_SIN_RECORDAR = 12

interface SesionGuardada {
  usuarioId: number
  expiraEn: string
}

function leerSesion(): SesionGuardada | null {
  const texto = localStorage.getItem(CLAVE_SESION) ?? sessionStorage.getItem(CLAVE_SESION)
  if (!texto) return null
  try {
    const s = JSON.parse(texto) as SesionGuardada
    return new Date(s.expiraEn).getTime() > Date.now() ? s : null
  } catch {
    return null
  }
}

/** Borra la sesión guardada en este dispositivo. */
export function borrarSesionGuardada() {
  localStorage.removeItem(CLAVE_SESION)
  sessionStorage.removeItem(CLAVE_SESION)
}

/**
 * Sesión del usuario en este dispositivo. "Recordarme" la guarda 30 días;
 * si no, dura mientras la pestaña esté abierta (máximo 12 horas).
 */
export const useAuthStore = defineStore('auth', () => {
  const usuario = ref<UsuarioSesion | null>(null)
  const hayUsuarios = ref(false)
  let promesaRestaurar: Promise<void> | null = null

  function fijarUsuario(u: UsuarioSesion | null) {
    usuario.value = u
    fijarActor(u ? { id: u.id, usuario: u.usuario } : null)
  }

  async function cargar() {
    hayUsuarios.value = (await contarUsuarios()) > 0
    const sesion = leerSesion()
    const u = sesion && hayUsuarios.value ? await cargarUsuarioSesion(sesion.usuarioId) : null
    if (!u) borrarSesionGuardada()
    fijarUsuario(u)
  }

  /** Recupera la sesión guardada (una sola vez por carga de la app). */
  function restaurar(): Promise<void> {
    promesaRestaurar ??= cargar()
    return promesaRestaurar
  }

  async function ingresar(nombreUsuario: string, clave: string, recordar: boolean): Promise<ResultadoIngreso> {
    const r = await ingresarServicio(nombreUsuario, clave)
    if (r.ok) {
      const horas = recordar ? DIAS_RECORDAR * 24 : HORAS_SIN_RECORDAR
      const sesion: SesionGuardada = { usuarioId: r.usuario.id, expiraEn: new Date(Date.now() + horas * 3_600_000).toISOString() }
      borrarSesionGuardada()
      ;(recordar ? localStorage : sessionStorage).setItem(CLAVE_SESION, JSON.stringify(sesion))
      hayUsuarios.value = true
      fijarUsuario(r.usuario)
    }
    return r
  }

  async function salir() {
    if (usuario.value) await registrarAuditoria({ modulo: 'auth', accion: 'salida' })
    borrarSesionGuardada()
    fijarUsuario(null)
  }

  /** Vuelve a leer el usuario (después de cambiar la clave o editar su propio perfil). */
  async function refrescar() {
    if (!usuario.value) return
    const u = await cargarUsuarioSesion(usuario.value.id)
    if (!u) borrarSesionGuardada()
    fijarUsuario(u)
  }

  function puede(modulo: string, accion: Accion = 'ver') {
    return tienePermiso(usuario.value, modulo, accion)
  }

  const iniciales = computed(() =>
    (usuario.value?.nombre ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  )

  return { usuario, hayUsuarios, iniciales, restaurar, ingresar, salir, refrescar, puede }
})
