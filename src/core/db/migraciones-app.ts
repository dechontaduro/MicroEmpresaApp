import type { Migracion } from './migraciones'

// Vite incluye en el build el texto de cada archivo SQL de /drizzle.
const archivos = import.meta.glob<string>('/drizzle/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export const migracionesApp: Migracion[] = Object.entries(archivos).map(([ruta, sql]) => ({
  nombre: ruta.split('/').at(-1)!,
  sql,
}))
