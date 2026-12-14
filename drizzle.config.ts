import { defineConfig } from 'drizzle-kit'

// Las migraciones se generan con `npm run db:generate` y se aplican en el
// navegador al abrir la base (ver src/core/db/migraciones.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/modules/*/schema.ts',
  out: './drizzle',
})
