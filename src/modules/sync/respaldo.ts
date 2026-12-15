/**
 * Copia de la base local que se guarda antes de reemplazarla con la de Drive,
 * para poder recuperarla si se eligió mal. Se guarda en IndexedDB (separada de
 * la base) y solo se conserva la última.
 */

const BASE = 'microempresa-respaldos'
const ALMACEN = 'copias'
const CLAVE = 'ultima'

export interface RespaldoLocal {
  fecha: string
  motivo: string
  bytes: Uint8Array
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN)
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rechazar(pedido.error)
  })
}

async function usar<T>(modo: IDBTransactionMode, accion: (almacen: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir()
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const pedido = accion(db.transaction(ALMACEN, modo).objectStore(ALMACEN))
      pedido.onsuccess = () => resolver(pedido.result as T)
      pedido.onerror = () => rechazar(pedido.error)
    })
  } finally {
    db.close()
  }
}

export async function guardarRespaldo(bytes: Uint8Array, motivo: string): Promise<void> {
  const r: RespaldoLocal = { fecha: new Date().toISOString(), motivo, bytes }
  await usar('readwrite', (a) => a.put(r, CLAVE))
}

export async function obtenerRespaldo(): Promise<RespaldoLocal | null> {
  try {
    return (await usar<RespaldoLocal | undefined>('readonly', (a) => a.get(CLAVE))) ?? null
  } catch {
    return null
  }
}
