# MicroEmpresa

PWA en Vue 3 + Vuetify para gestionar empleados y nómina de una microempresa colombiana. La base de datos es SQLite y corre en el navegador (SQLite WASM con almacenamiento OPFS). Ver el plan en [docs/PLAN.md](docs/PLAN.md).

## Comandos

```bash
npm install          # instalar dependencias
npm run dev          # servidor de desarrollo (http://localhost:5173)
npm test             # pruebas unitarias (Vitest)
npm run build        # verificación de tipos + build de producción en dist/
npm run preview      # servir el build (prueba de la PWA y del modo sin conexión)
npm run db:generate  # generar una migración SQL después de cambiar un schema.ts
npm run icons        # regenerar los íconos de la PWA desde public/logo.svg
```

## Estructura

- `src/core/db`: worker de SQLite, cliente, Drizzle y migraciones (se aplican solas al abrir la app).
- `src/core/utils`: fechas (días 360) y dinero (pesos enteros).
- `src/modules/<módulo>`: `schema.ts`, `repository.ts`, `store.ts`, `routes.ts`, `views/`.
- `drizzle/`: migraciones SQL generadas por drizzle-kit. **No editar a mano una migración ya publicada**: crear una nueva.
- `tests/`: pruebas de Vitest.

## Notas

- Los datos viven en el almacenamiento privado del navegador, uno por cada sitio (origen): `localhost:5173`, `localhost:4173` y el sitio publicado tienen bases distintas. Usa "Descargar copia" en Inicio para respaldar.
- Para agregar un módulo: crear su carpeta en `src/modules`, exportar su `schema.ts` en `src/core/db/schema.ts`, registrar sus rutas en `src/core/router/index.ts` y su opción en `src/core/router/menu.ts`.
