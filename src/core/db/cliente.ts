import type {
  InfoBase,
  MetodoConsulta,
  Respuesta,
  Sentencia,
  Solicitud,
  SolicitudConId,
  ValorSql,
} from './protocolo'

/**
 * Cliente que habla con el Web Worker de SQLite. Las solicitudes se procesan
 * en orden dentro del worker, así que no se pisan entre sí.
 */
class ClienteSqlite {
  private worker: Worker | null = null
  private secuencia = 0
  private pendientes = new Map<number, { resolver: (v: unknown) => void; rechazar: (e: Error) => void }>()

  private obtenerWorker(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (evento: MessageEvent<Respuesta>) => {
      const r = evento.data
      const pendiente = this.pendientes.get(r.id)
      if (!pendiente) return
      this.pendientes.delete(r.id)
      if (r.ok) pendiente.resolver(r.resultado)
      else pendiente.rechazar(new Error(r.error))
    })
    worker.addEventListener('error', (evento) => {
      const error = new Error(evento.message || 'Error en el worker de SQLite')
      for (const p of this.pendientes.values()) p.rechazar(error)
      this.pendientes.clear()
    })
    this.worker = worker
    return worker
  }

  private enviar<T>(solicitud: Solicitud): Promise<T> {
    const id = ++this.secuencia
    return new Promise<T>((resolver, rechazar) => {
      this.pendientes.set(id, { resolver: resolver as (v: unknown) => void, rechazar })
      this.obtenerWorker().postMessage({ ...solicitud, id } as SolicitudConId)
    })
  }

  iniciar(): Promise<InfoBase> {
    return this.enviar({ tipo: 'iniciar' })
  }

  ejecutar(sql: string, params: ValorSql[], metodo: MetodoConsulta): Promise<unknown> {
    return this.enviar({ tipo: 'ejecutar', sql, params, metodo })
  }

  /** Ejecuta varias sentencias dentro de una transacción. */
  lote(sentencias: Sentencia[]): Promise<void> {
    return this.enviar({ tipo: 'lote', sentencias })
  }

  /** Devuelve el archivo .sqlite completo. */
  exportar(): Promise<Uint8Array> {
    return this.enviar({ tipo: 'exportar' })
  }

  /** Reemplaza la base por el archivo dado (lo valida y, si falla, deja la anterior). */
  importar(bytes: Uint8Array): Promise<void> {
    return this.enviar({ tipo: 'importar', bytes })
  }
}

export const sqlite = new ClienteSqlite()
