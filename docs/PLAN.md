# Plan inicial — MicroEmpresaApp

Gestión de una microempresa colombiana: usuarios, empleados, contratación y nómina (mensual, anual y parcial). Uso principal en el celular; también se puede abrir desde el navegador de un computador. Base de datos SQLite sincronizable por Google Drive.

---

## 1. Decisiones técnicas

La app será una **PWA** (aplicación web instalable): se abre desde el navegador y se "instala" en la pantalla de inicio del celular. No hay versión de escritorio ni app de tienda. En el computador se usa la misma PWA desde el navegador, sin desarrollo adicional.

| Tema | Propuesta | Por qué |
|---|---|---|
| Framework | **Vue 3 + TypeScript + Vite** | Pedido del usuario; tipado fuerte para los cálculos. |
| PWA | `vite-plugin-pwa` (manifest + service worker) | Instalable en el celular y funciona sin conexión. |
| UI | **Vuetify 3**: framework visual de componentes (Material Design) con tema de colores propio, modo claro/oscuro e íconos Material Design Icons | La app no se hace en HTML puro: usa componentes ya diseñados (barra inferior de navegación, tarjetas, tablas, formularios con validación, selectores de fecha, diálogos) que se ven bien y se adaptan al celular. |
| Base de datos | **SQLite WASM oficial** (`@sqlite.org/sqlite-wasm`) con el almacenamiento `opfs-sahpool`, en un Web Worker | SQLite real en el navegador; guarda en el almacenamiento privado del sitio (OPFS) y no requiere cabeceras especiales del servidor. |
| Acceso a datos | **Drizzle ORM** (driver `sqlite-proxy`) + migraciones SQL con `drizzle-kit` | Consultas tipadas y migraciones versionadas que se ejecutan al abrir la base. |
| Estado / navegación | Pinia + Vue Router (guards por permiso) | Estándar en Vue; las rutas se protegen según el rol. |
| Sincronización | Google Identity Services + Google Drive API v3 (desde el navegador) | Subir/bajar el archivo `.sqlite` completo a una carpeta de Drive compartible. |
| Contraseñas | Hash con `bcryptjs` (nunca texto plano) | La DB no se cifra (por ahora), pero las claves sí van con hash. |
| Cálculos | Motor de nómina en TypeScript puro, sin dependencias de Vue | Pruebas unitarias con **Vitest** con casos reales de liquidación. |
| Dinero | Enteros en pesos (sin decimales flotantes); redondeo explícito | Evita errores de redondeo. |
| Publicación | Hosting estático con HTTPS (Firebase Hosting, Netlify o Cloudflare Pages) | La app no tiene servidor propio: todo corre en el dispositivo. |

**Riesgos de la PWA y cómo se mitigan**
- Los datos viven en el almacenamiento del navegador. Si el usuario borra los datos del sitio, se pierden → la app pide almacenamiento persistente (`navigator.storage.persist()`), recuerda sincronizar con Drive y muestra la fecha de la última copia.
- Requiere un navegador reciente (Chrome/Edge en Android, Safari 16.4+ en iPhone).
- Cada navegador o dispositivo tiene su propia copia; Drive es el punto de intercambio.

---

## 2. Estructura de carpetas (un módulo por carpeta)

```
src/
  core/
    db/              # Worker de SQLite, cliente Drizzle, migraciones
    nomina-engine/   # Motor de cálculo puro en TS (salario, SS, prestaciones, novedades)
    utils/           # Fechas (días 360), dinero, formatos
    components/      # Componentes Vue compartidos
    router/          # Vue Router + guards de permisos
  modules/
    auth/            # Login, sesión, primer arranque
    usuarios/        # CRUD de usuarios, roles y permisos
    parametros/      # Empresa y parámetros legales por año
    empleados/       # Datos personales del empleado
    contratacion/    # Ingreso, retiro, reingreso, ajustes de salario, historial
    novedades/       # Incapacidades, licencias, vacaciones disfrutadas
    nomina/          # Nómina mensual / quincenal (borrador → cerrada)
    liquidaciones/   # Anual, parcial/simulación, final por retiro; versiones
    sync/            # Google Drive: subir, bajar, importar DB compartida
    facturas/        # (futuro)
tests/
  nomina-engine/     # Casos de prueba de cálculos (Vitest)
```

Cada módulo contiene `schema.ts` (tablas Drizzle), `repository.ts` (consultas), `store.ts` (Pinia), `routes.ts`, `views/` (páginas) y `components/`.

---

## 3. Modelo de datos (primera versión)

### Usuarios y seguridad
- **usuarios**: id, nombre, usuario, hash_clave, activo, rol_id, creado_en.
- **roles**: id, nombre (inicialmente solo `admin`).
- **permisos_rol**: rol_id, modulo, puede_ver, puede_editar. *(Se deja lista para las vistas parciales futuras.)*
- **auditoria**: id, usuario_id, fecha, modulo, accion, entidad, entidad_id, detalle (JSON).

### Empresa y parámetros legales
- **empresa**: nombre, NIT/documento, **tipo_persona** (`natural` | `juridica`), dirección, logo.
- **parametros_anuales**: año, smmlv, auxilio_transporte, % salud (empleado/empleador), % pensión (empleado/empleador), tabla del fondo de solidaridad, % caja, % ICBF, % SENA, tabla ARL por clase de riesgo, tope del auxilio de transporte (2 SMMLV), **aplica_exoneracion_114_1** (sí/no, por año), % de incapacidad general.
  - El tipo de persona y la exoneración son **configurables**. La app avisa si la combinación no cuadra (por ejemplo, una persona natural con menos de 2 empleados no tiene exoneración).
  - Se registran también los **años anteriores** que se quieran cargar (ver sección 6).

### Empleados y contratación
- **empleados**: id, tipo_doc, documento, nombres, apellidos, fecha_nacimiento, teléfono, dirección, banco/cuenta, activo.
- **contratos** (un registro por período laboral; un reingreso crea un contrato nuevo):
  - id, empleado_id, fecha_ingreso, fecha_retiro (*null* = vigente, sin fecha de terminación), tipo_contrato (indefinido, fijo, obra/labor), cargo, motivo_retiro, observaciones.
  - **jornada**: `completa` | `medio_tiempo` | `por_dias` (+ días por semana para `por_dias`).
  - **periodicidad_pago**: `mensual` | `quincenal` (por empleado).
  - **modalidad_cotizacion**: `mensual` | `por_semanas` (cotización por semanas del Decreto 2616 de 2013, para tiempo parcial con ingreso menor a 1 SMMLV).
  - **aporta_salud** (false = régimen subsidiado), clase_riesgo_arl, eps, afp, caja.
- **salarios_contrato**: id, contrato_id, vigente_desde, **tipo_salario** (`mensual` | `diario`), valor, motivo (inicial, ajuste anual, ascenso…).
  - El salario de cualquier fecha = el registro más reciente con `vigente_desde <= fecha`.
  - Aviso si el valor queda por debajo del mínimo proporcional a la jornada.

### Novedades (`novedades`)
- **novedades**: id, contrato_id, tipo, fecha_inicio, fecha_fin, días, valor, soporte/nota.
  - Tipos: `incapacidad_general`, `incapacidad_laboral`, `licencia_maternidad`, `licencia_paternidad`, `licencia_remunerada`, `licencia_no_remunerada`, `vacaciones_disfrutadas`, `vacaciones_compensadas`.
- **pagos_prestaciones**: id, contrato_id, concepto (`prima`, `cesantias_consignadas`, `intereses_cesantias`, `vacaciones`), periodo_desde, periodo_hasta, días, valor, fecha_pago, origen (`sistema` | `historico`).
  - Sirve para descontar en las liquidaciones lo que ya se pagó (prima de junio, vacaciones disfrutadas, etc.).
- **saldos_iniciales**: contrato_id, fecha_corte, concepto (días de vacaciones pendientes, cesantías no consignadas…), días, valor.
  - Permite empezar desde una fecha sin cargar toda la historia anterior.

### Nómina
- **nominas**: id, año, mes, estado (`borrador` | `cerrada`), origen (`sistema` | `historico`), fecha_cierre, usuario_id.
- **nomina_detalle**: nomina_id, contrato_id, concepto, días, base, valor, tipo (`devengo` | `deduccion` | `aporte_empleador` | `provision`), quincena (`1` | `2` | null).
- **nomina_pagos**: nomina_id, contrato_id, quincena (`1` | `2` | `mes`), fecha_pago, neto_pagado.

### Liquidaciones
- **liquidaciones**: id, contrato_id, tipo (`anual` | `parcial` | `final_retiro`), fecha_desde, fecha_hasta, año, **version**, estado (`simulacion` | `oficial` | `reemplazada`), origen (`sistema` | `historico`), conceptos_excluidos (JSON), creada_por, creada_en, nota.
- **liquidacion_detalle**: liquidacion_id, concepto, días, base, explicación del cálculo, valor.
- Regla: por contrato y año solo puede haber **una** liquidación `oficial` vigente. Volver a liquidar crea `version + 1` y marca la anterior como `reemplazada` (nunca se borra).

---

## 4. Módulos y funcionalidades

### 4.1 Login y primer arranque (`auth`)
1. Primer uso: **"Crear base nueva"** (datos de la empresa + usuario administrador) o **"Cargar base compartida"** (desde Google Drive o un archivo `.sqlite`).
2. Login con usuario y contraseña; la sesión se recuerda en el dispositivo.
3. Bloqueo después de varios intentos fallidos; cierre de sesión.
4. Las rutas se protegen con los permisos del rol.

> Nota: como la DB no está cifrada y se comparte por Drive, el login controla el uso **dentro de la app**, no protege el archivo.

### 4.2 Registro de usuarios (`usuarios`)
- Crear, editar y desactivar usuarios (solo el admin); cambiar y restablecer contraseña.
- Asignar rol. Al inicio solo existe `admin`; la tabla de permisos por módulo ya queda creada.

### 4.3 Empleados y contratación (`empleados`, `contratacion`)
- **Incorporación**: datos personales + contrato (jornada, periodicidad de pago, modalidad de cotización) + salario inicial + afiliaciones + indicador de régimen subsidiado. Se aceptan **fechas pasadas** para cargar contratos de años anteriores.
- **Ajuste de salario**: nuevo registro con fecha de vigencia (por ejemplo, un aumento desde marzo).
- **Retiro**: fecha y motivo → ofrece generar la **liquidación final**.
- **Reingreso**: contrato nuevo para el mismo empleado; los períodos no se mezclan.
- **Historial**: línea de tiempo por empleado (contratos, salarios, novedades, nóminas, pagos de prestaciones y liquidaciones) y lista filtrable (activos, retirados, todos).

### 4.4 Novedades (`novedades`)
| Novedad | Efecto en el cálculo (parametrizable) |
|---|---|
| Incapacidad general | Días 1–2 a cargo del empleador; desde el día 3 a cargo de la EPS. Se reconoce el 66,67 %, sin bajar del salario mínimo diario. |
| Incapacidad laboral | 100 % a cargo de la ARL |
| Licencia de maternidad/paternidad | 100 % a cargo de la EPS |
| Licencia remunerada | Se paga como salario normal |
| Licencia no remunerada | No se paga salario; descuenta días para cesantías y vacaciones; los aportes siguen la regla configurada |
| Vacaciones disfrutadas | Se pagan con el salario básico, descuentan del saldo de días y se registran en `pagos_prestaciones` |
| Vacaciones compensadas | Pago en dinero de días no disfrutados |

### 4.5 Nómina (`nomina`)
Por cada contrato activo en el mes (proporcional si entró o salió a mitad de mes; meses de 30 días):

| Concepto | Regla (configurable por año) |
|---|---|
| Salario | Mensual: salario × días trabajados / 30. Por días: valor día × días trabajados. Medio tiempo: salario pactado proporcional |
| Incapacidades / licencias | Según la sección 4.4 |
| Auxilio de transporte | Si el salario ≤ 2 SMMLV; proporcional a los días trabajados (no a las horas) |
| Salud empleado | 4 % del IBC (0 si `aporta_salud = false`) |
| Pensión empleado | 4 % del IBC |
| Fondo de solidaridad | 1 %–2 % si el IBC ≥ 4 SMMLV |
| Salud empleador | 8,5 % (0 si aplica la exoneración del art. 114-1 ET) |
| Pensión empleador | 12 % |
| ARL | Según la clase de riesgo |
| Caja de compensación | 4 % |
| ICBF / SENA | 3 % / 2 % (0 si aplica la exoneración) |
| Provisiones | Cesantías, intereses, prima y vacaciones del mes (informativas) |

- **IBC**: salario devengado (sin auxilio de transporte). Mínimo 1 SMMLV con modalidad `mensual`. Con modalidad `por_semanas` se cotiza por semanas: 1–7 días = 1 semana … más de 21 días = mes completo.
- **Pago quincenal** (por empleado): la 1.ª quincena paga la mitad del salario y del auxilio; la 2.ª paga el resto, las novedades y las deducciones de seguridad social del mes (regla configurable). Los aportes siempre se calculan por mes.
- Flujo: **generar borrador → revisar/ajustar → cerrar**. Una nómina cerrada no se edita; se puede reabrir y queda registrado en la auditoría.
- Salidas: resumen del mes, desprendible por empleado (PDF/compartir) y totales para la PILA.

### 4.6 Liquidaciones (`liquidaciones`)
Un **solo motor** que recibe `contrato`, `fecha_desde`, `fecha_hasta` y `conceptos_incluidos`; los tres tipos son configuraciones de ese motor:

| Tipo | Rango | Uso |
|---|---|---|
| **Anual** | 1 ene – 31 dic (o desde el ingreso) | Cierre oficial del año, con versiones |
| **Parcial / simulación** | Cualquier rango elegido | "¿Cuánto le debo hasta hoy?", simulaciones |
| **Final por retiro** | Inicio del período pendiente – fecha de retiro | Al retirar un empleado (se puede guardar como oficial) |

Conceptos (cada uno se puede incluir o excluir):

| Concepto | Fórmula base |
|---|---|
| Salario pendiente | salario × días / 30 |
| Auxilio de transporte pendiente | Si aplica |
| Seguridad social pendiente | Según las reglas de la nómina |
| **Cesantías** | (salario + aux. transporte) × días / 360 |
| **Intereses de cesantías** | cesantías × días × 12 % / 360 |
| **Prima de servicios** | (salario + aux. transporte) × días del semestre / 360, menos la prima ya pagada (`pagos_prestaciones`) |
| **Vacaciones** | salario básico × días / 720, menos los días ya disfrutados o compensados (más el saldo inicial, si existe) |
| Indemnización (opcional) | Si el despido fue sin justa causa (según el tipo de contrato) |

- Para los empleados de medio tiempo y por días, la base es lo efectivamente devengado en el período.
- **Base cuando el salario cambió**: si hubo variación en los últimos 3 meses se usa el promedio del período; si no, el salario actual (regla guardada como parámetro).
- Los días de licencia no remunerada se descuentan donde corresponde.
- Cada línea guarda la **explicación del cálculo** (base, días, fórmula) para poder verificarla.
- Se guarda como **simulación** (no afecta nada) o como **oficial** (con versiones). Al guardar una oficial se registran los pagos correspondientes en `pagos_prestaciones`.

### 4.7 Sincronización (`sync`)
- Iniciar sesión con Google y elegir una carpeta o un archivo de Drive.
- **Subir**: exportar la base desde el worker (copia consistente) y subirla con metadatos (versión del esquema, dispositivo, fecha).
- **Bajar / importar**: descargar, validar el esquema, migrar si es de una versión anterior y reemplazar la base local (guardando antes una copia local).
- **Conflictos**: se compara el `modifiedTime` de Drive con el de la última sincronización; si los dos cambiaron, se avisa y el usuario decide cuál conservar.
- "Cargar desde base compartida": abrir un archivo que otra persona compartió en Drive.
- Indicador visible de la última copia en Drive y recordatorio si pasan varios días sin sincronizar.

---

## 5. Fases de desarrollo

| Fase | Entregable | Criterio de "listo" |
|---|---|---|
| **0. Base del proyecto** | Vue + Vite + Vuetify + PWA, SQLite WASM + Drizzle, estructura de carpetas, navegación, datos de la empresa y parámetros por año (incluidos los años anteriores) | Se instala en el celular, funciona sin conexión y la DB se crea con su migración inicial |
| **1. Login y usuarios** | Primer arranque, login, CRUD de usuarios, roles y permisos, auditoría | El admin crea usuarios y entra con ellos |
| **2. Empleados y contratación** | Incorporación (con fechas pasadas), ajuste de salario, retiro, reingreso, historial | Un empleado con 2 contratos y 3 salarios muestra su historial correcto |
| **3. Motor de nómina + pruebas** | `core/nomina-engine` con pruebas en Vitest: jornadas, cotización por semanas, subsidiado, exoneración, incapacidades, cambio de salario | Las pruebas pasan con casos calculados a mano |
| **4. Novedades y nómina** | Novedades, nómina mensual y quincenal, cierre, desprendibles, totales | Se cierra un mes real y cuadra con el cálculo manual |
| **5. Liquidaciones** | Anual, parcial/simulación y final, exclusión de conceptos, versiones, descuento de lo ya pagado | Volver a liquidar crea la v2 y conserva la v1 |
| **6. Sincronización con Drive** | Subir/bajar, importar base compartida, conflictos | Dos dispositivos intercambian la base sin perder datos |
| **7. Reportes** | PDF/Excel de nómina y liquidaciones | Se pueden compartir desde el celular |
| Futuro | Facturas, vistas parciales por rol, cifrado, horas extra/recargos, bonos/comisiones, importador de datos históricos, archivo PILA | — |

Las fases 2 y 3 se pueden trabajar en paralelo: el motor no depende de la interfaz.

---

## 6. Carga de años anteriores (manual, sin importador)

No se construye un importador por ahora. Los años anteriores se cargan con las mismas pantallas:

1. **Parámetros**: registrar el SMMLV, el auxilio de transporte y los porcentajes de cada año anterior (se pueden precargar los valores oficiales de los años que se necesiten).
2. **Contratos y salarios** con sus fechas reales (el formulario acepta fechas pasadas).
3. **Novedades y pagos de prestaciones** de esos años (prima pagada, vacaciones disfrutadas, cesantías consignadas).
4. **Nóminas y liquidaciones históricas**: se calculan con los parámetros del año correspondiente, se pueden ajustar al valor realmente pagado y se guardan con `origen = historico`. Para agilizar, el modo "histórico" genera y cierra el mes en un solo paso.
5. **Alternativa rápida**: en lugar de cargar toda la historia, registrar **saldos iniciales** a una fecha de corte (por ejemplo, días de vacaciones pendientes al 31/12).

Lo que se cargue a mano queda en las mismas tablas, así un importador futuro solo tendría que llenarlas.

---

## 7. Decisiones tomadas

- Empleador **persona natural o jurídica: configurable** (con exoneración del art. 114-1 configurable por año).
- Periodicidad de pago **configurable por empleado** (mensual o quincenal).
- Jornadas: **tiempo completo, medio tiempo y por días**.
- Novedades: **incapacidades y licencias**, y **vacaciones y prima pagadas**. Las horas extra, los recargos y los bonos quedan para el futuro.
- **Solo PWA**: sin versión de escritorio, sin Quasar ni Capacitor.
- Años anteriores: **carga manual**, sin importador.

## 8. Preguntas pendientes

1. ¿Se registra la **dotación** (3 entregas al año para quienes ganan ≤ 2 SMMLV)?
2. ¿Los PDF llevan el logo y los datos de la empresa?
3. ¿Desde qué año se van a cargar datos, para precargar los parámetros oficiales de esos años?
4. ¿Dónde se publicará la PWA (Firebase Hosting, Netlify, Cloudflare Pages u otro)? Se necesita un dominio con HTTPS para el login de Google.
5. Las reglas de la cotización por semanas, de los aportes durante una licencia no remunerada y las demás marcadas con ⚖️ en [`REGLAS-NOMINA.md`](REGLAS-NOMINA.md) conviene **validarlas con el contador**. El motor ya las tiene en `src/core/nomina-engine/reglas.ts` para ajustarlas sin rehacer cálculos.
