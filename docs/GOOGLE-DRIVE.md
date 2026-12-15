# Configurar la sincronización con Google Drive

La app guarda la base en el navegador y la sincroniza como un archivo `.sqlite3` en Google Drive. Para eso necesita un proyecto de Google Cloud con tres datos. **Ninguno es secreto**: quedan visibles en el código del sitio, y se protegen restringiéndolos a las direcciones de la app.

| Dato | Variable | Para qué |
|---|---|---|
| Id de cliente OAuth | `VITE_GOOGLE_CLIENT_ID` | Conectar la cuenta de Google y subir/bajar el archivo. Sin él, la sincronización no aparece. |
| Clave de API | `VITE_GOOGLE_API_KEY` | El selector de archivos de Drive ("Elegir en Drive"), para abrir una base subida desde otro dispositivo o compartida por otra persona. |
| Número del proyecto | `VITE_GOOGLE_APP_ID` | También para el selector de archivos. |

La app usa el permiso **`drive.file`**: solo ve los archivos que ella misma creó o que el usuario eligió en el selector. No puede leer el resto del Drive. Por ser un permiso no sensible, Google no exige verificar la app.

## 1. Crear el proyecto y activar las APIs

1. Entra a <https://console.cloud.google.com/> con la cuenta de Google de la empresa y crea un proyecto (por ejemplo, "MicroEmpresa").
2. En **APIs y servicios → Biblioteca**, activa **Google Drive API** y **Google Picker API**.

## 2. Pantalla de consentimiento

1. **APIs y servicios → Pantalla de consentimiento de OAuth** (o "Google Auth Platform → Branding").
2. Tipo de usuario: **Externo**. Nombre de la app, correo de soporte y correo del desarrollador.
3. En **Permisos (scopes)** agrega `.../auth/drive.file`.
4. Publícala (**Publicar app**, estado "En producción"). Como `drive.file` no es sensible, no requiere revisión de Google. Si la dejas "En prueba", agrega en **Usuarios de prueba** los correos de quienes la usarán.

## 3. Id de cliente OAuth

1. **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**.
2. Tipo: **Aplicación web**.
3. **Orígenes de JavaScript autorizados** (sin barra ni ruta al final):
   - `https://dechontaduro.github.io`
   - `http://localhost:5173` (para desarrollo)
4. No hace falta "URI de redireccionamiento". Copia el **ID de cliente** (`….apps.googleusercontent.com`).

## 4. Clave de API (para el selector)

1. **Credenciales → Crear credenciales → Clave de API**.
2. Edítala y restríngela:
   - **Restricciones de aplicaciones → Sitios web (referentes HTTP)**: `https://dechontaduro.github.io/*` y `http://localhost:5173/*`.
   - **Restricciones de API**: solo **Google Picker API**.

## 5. Número del proyecto

En la página principal del proyecto (**Panel**, tarjeta "Información del proyecto") copia el **Número del proyecto** (solo dígitos).

## 6. Ponerlos en la app

**GitHub Pages:** en el repositorio, **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable**, crea:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_API_KEY`
- `GOOGLE_APP_ID`

Luego vuelve a publicar: haz un push o, en **Actions → Publicar en GitHub Pages → Run workflow**.

**Desarrollo local:** crea en la raíz del proyecto un archivo `.env.local` (ya está ignorado por git) con:

```
VITE_GOOGLE_CLIENT_ID=….apps.googleusercontent.com
VITE_GOOGLE_API_KEY=…
VITE_GOOGLE_APP_ID=…
```

y reinicia `npm run dev`.

## Cómo funciona la sincronización

- **Subir a Drive** (primera vez): crea el archivo en el Drive de la cuenta conectada. Se puede mover a cualquier carpeta.
- **Sincronizar**: compara con la última sincronización.
  - Solo cambió este dispositivo → sube.
  - Solo cambió Drive → baja y recarga la app.
  - Cambiaron los dos → pregunta cuál conservar. La versión descartada no se pierde: la local queda como **respaldo local** en el dispositivo, y la de Drive en el **historial de versiones** de Drive.
- Ingresar o solo consultar no cuenta como cambio (no se tienen en cuenta la auditoría ni la fecha de último ingreso).
- **Compartir con otra persona:** desde Google Drive, comparte el archivo con su correo como **editor**. Ella, en su app, elige **Elegir en Google Drive** (en la bienvenida o en *Google Drive*) e ingresa con su usuario de la app.
- La base **no está cifrada**: quien tenga acceso al archivo en Drive puede abrirlo con cualquier programa de SQLite. El usuario y la contraseña protegen el uso dentro de la app, no el archivo.
- No es edición simultánea: si dos personas cambian la base al mismo tiempo, al sincronizar habrá que elegir una de las dos versiones. Conviene sincronizar al empezar y al terminar de trabajar.
