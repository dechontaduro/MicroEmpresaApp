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
- `src/core/nomina-engine`: motor de nómina puro (sin Vue ni base de datos). Reglas y dudas para el contador en `docs/REGLAS-NOMINA.md`.
- `src/core/utils`: fechas (días 360) y dinero (pesos enteros).
- `src/modules/<módulo>`: `schema.ts`, `repository.ts`, `store.ts`, `routes.ts`, `views/`.
- `drizzle/`: migraciones SQL generadas por drizzle-kit. **No editar a mano una migración ya publicada**: crear una nueva.
- `tests/`: pruebas de Vitest.

## Notas

- Los datos viven en el almacenamiento privado del navegador, uno por cada sitio (origen): `localhost:5173`, `localhost:4173` y el sitio publicado tienen bases distintas. Usa "Descargar copia" en Inicio para respaldar.
- Al abrir la app sin usuarios aparece la **bienvenida**: crear base nueva (empresa + administrador) o cargar una copia `.sqlite3`.
- Credenciales de prueba para la base de desarrollo: `tests/fixtures/credenciales-dev.local.json` (ignorado por git).
- Permisos: el rol Administrador (id 1) puede todo. Las rutas declaran `meta.modulo` / `meta.requiereEditar` y el guard de `src/core/router/index.ts` las protege; el menú se filtra igual.
- Escrituras de varios pasos (p. ej. incorporar = empleado + contrato + salario): envolverlas en `enTransaccion()` de `src/core/db/transaccion.ts` para que se guarde todo o nada.
- Reglas de negocio: lanzar `ErrorNegocio` (de `src/core/utils/errores.ts`); su mensaje se muestra tal cual.
- Errores: usar `mensajeError()` de `src/core/utils/errores.ts` para mostrar errores; nunca el texto crudo de una consulta SQL.
- Para agregar un módulo: crear su carpeta en `src/modules`, exportar su `schema.ts` en `src/core/db/schema.ts`, registrar sus rutas en `src/core/router/index.ts`, su opción en `src/core/router/menu.ts` y su clave en `MODULOS` de `src/core/permisos.ts`.
