# Seguimiento — Gestión de Atención Estudiantil

Versión Next.js + TypeScript + Prisma de la app de seguimiento estudiantil.

## Por qué esta pila y no Astro

Astro brilla en sitios donde la mayor parte de la página es contenido estático
(blogs, marketing, documentación) y solo hay pequeñas islas interactivas.
Esta app es lo opuesto: dashboard con KPIs en vivo, tablas filtrables,
modales, formularios y gráficos — prácticamente todo es dinámico. Con Astro
terminarías metiendo casi toda la app dentro de una sola isla de React,
perdiendo su ventaja principal (poco JS enviado al cliente) sin ganar nada.

**Next.js (App Router)** encaja mejor porque:
- Los *Server Components* leen la base de datos directamente en el servidor
  (`app/page.tsx`, `app/estudiantes/page.tsx`, etc.) sin necesidad de armar
  una API REST intermedia.
- Los *Server Actions* (`app/estudiantes/actions.ts`, `app/atenciones/actions.ts`)
  permiten que los formularios llamen funciones del servidor directamente.
- Es el framework de React con más soporte, documentación y comunidad —
  relevante si más adelante suman más desarrolladores al proyecto.

## Base de datos

Se usa **SQLite** vía **Prisma** por defecto: es un solo archivo
(`prisma/dev.db`), cero configuración, perfecto para desarrollo o para un
equipo pequeño que corre la app en un solo servidor. A diferencia de la
primera versión (HTML + almacenamiento por usuario), aquí **todos los
coordinadores comparten la misma base de datos**.

Cuando necesites multiusuario concurrente en producción real, cambia en
`prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql"   // en vez de "sqlite"
  url      = env("DATABASE_URL")
}
```

y apunta `DATABASE_URL` a Postgres (por ejemplo con [Supabase](https://supabase.com)
o [Neon](https://neon.tech), ambos con plan gratuito). El resto del código
(lib/logic.ts, las páginas, las server actions) no cambia nada.

## Cómo correrlo

```bash
npm install
npx prisma db push     # crea/actualiza las tablas
npm run db:seed        # carga estudiantes, atenciones, un coordinador y el administrador (¡borra los datos existentes!)
npm run dev             # http://localhost:3000
```

Te va a redirigir a `/login`. Cuentas de ejemplo del seed:

- Coordinadora: `paula.vidal@inacapmail.cl` / `inacap2026`
- Administrador: `admin@inacapmail.cl` / el valor de `ADMIN_PASSWORD` (por defecto `admin2026`)

**Base de datos ya en uso (Supabase):** no uses `db:seed` (borra todo). En su lugar:

1. Ejecuta `prisma/migrate-asistencia.sql` en el SQL Editor de Supabase (convierte
   `inasistencias` → `asistencia` en % conservando los datos).
2. `npx prisma db push` (agrega las columnas nuevas de `User`).
3. `ADMIN_PASSWORD="una-clave-segura" npm run db:admin` (crea `admin@inacapmail.cl` sin tocar nada más).
4. **Super administrador:** ejecuta `prisma/migrate-super-admin.sql` (o el `db push` del paso 2) y luego
   `SUPER_ADMIN_PASSWORD="otra-clave-segura" npm run db:super` (crea `matias.montecinos16@inacapmail.cl` sin tocar nada más).

## Roles: super administrador, administrador y coordinador

- **Super administrador** (`SUPER_ADMIN_EMAILS` en `lib/auth.ts`): tiene todo lo del administrador y además decide **quién es administrador**
  en *Administración → Administradores* (`/admin/super`): puede dar o quitar el rol a cualquier cuenta habilitada. Su cuenta vive en el código,
  así que nadie puede quitársela ni dársela desde la página.
- **Administrador**: las cuentas de `ADMIN_EMAILS` (fijas) más las que el super administrador marque (columna `User.esAdmin`).
  Ve todas las carreras y gestiona coordinadores, pero **no** puede dar ni quitar el rol de administrador, ni reiniciar o deshabilitar a otros administradores.
- **Coordinador**: el resto; solo ve las carreras que se le asignan.
- El rol se lee de la base en cada petición (`lib/session.ts`): si el super administrador lo quita, deja de valer al instante. Cada cambio queda en la bitácora.

## Autenticación y cuentas

- Solo se puede iniciar sesión con correos **`@inacapmail.cl`** (`lib/auth.ts`).
- **Política de contraseñas** (`lib/password-policy.ts`). Toda contraseña que define el usuario
  —al cambiarla en **Mi perfil** o al restablecerla con el enlace— debe tener **mínimo 8 caracteres** y
  mezclar **mayúsculas, minúsculas, números y símbolos especiales** (`@ # $ % ! _` …). Se valida en el
  servidor (no se puede saltar desde el navegador) y los formularios muestran la lista de requisitos
  marcándose mientras se escribe. Las contraseñas temporales generadas por el sistema también la cumplen.
- **No hay registro público.** Las cuentas de coordinadores nuevos las crea
  `admin@inacapmail.cl` desde **Administración** (`/admin/usuarios`, visible solo para esa
  cuenta; se revalida en el middleware y en cada acción del servidor). Al crear una cuenta
  se genera una **contraseña temporal** aleatoria (12 caracteres, `lib/temp-password.ts`) y se
  envía al correo del coordinador. Al iniciar sesión con ella, el login lo lleva a **Mi perfil**
  para que defina la suya; al hacerlo, la temporal se borra. Si el correo no sale, el panel muestra
  la contraseña para entregarla. Cada fila de **Administración → Cuentas** tiene "Nueva contraseña
  temporal" para generar otra, y mientras la temporal siga vigente el administrador puede verla con
  **Ver contraseña** (se descifra en el servidor solo a su pedido y cada consulta queda en la bitácora).
  La temporal se guarda **cifrada con AES-256-GCM** (clave derivada de `AUTH_SECRET`); la contraseña con
  la que se inicia sesión sigue siendo solo un hash bcrypt. Si cambias `AUTH_SECRET`, las temporales
  pendientes ya no se pueden leer: genera una nueva.
  **Migración:** `npx prisma db push` (agrega `User.tempPassword` y `User.tempPasswordAt`) o ejecuta
  `prisma/migrate-temp-password.sql` en el SQL Editor de Supabase.
- **Cambio de contraseña tras 3 errores:** los intentos fallidos se cuentan en la base de datos
  (`User.failedAttempts`). Al tercero, el login muestra el botón **Cambiar contraseña**, que envía
  un enlace (1 h, un solo uso) al correo de la cuenta. La página `/cambiar-password` pide
  **solo la contraseña nueva, dos veces**. Se guarda únicamente el hash del enlace.
- Contraseñas hasheadas con `bcryptjs`; sesión en cookie httpOnly firmada (HMAC-SHA256),
  clave en `AUTH_SECRET`. `middleware.ts` protege todas las rutas salvo `/login` y `/cambiar-password`.
- `APP_URL` (opcional) fija la base de los enlaces de los correos; si falta se deduce de la petición.

## Asistencia en porcentaje

`Materia.asistencia` (antes `Student.asistencia`) es un `Float` de 0 a 100 (por defecto 100). Reglas en `lib/logic.ts`:
**menos de 75 %** → riesgo alto (`ASISTENCIA_CRITICA`), **menos de 85 %** → riesgo medio
(`ASISTENCIA_BAJA`). Se captura con decimales (ej. 82,5) en el formulario, se muestra como `%` en la
lista y la ficha, y en el CSV la columna se llama `asistencia` (acepta `85`, `85%` o `85,5`).

## Carreras, coordinadores y materias

**Carreras por coordinador.** En **Administración** (`/admin/usuarios`, paneles desplegables) el administrador
mantiene el catálogo de **Carreras** y, en "Carreras que atiende cada coordinador", marca qué carreras puede ver
cada uno (ej.: *Coordinador X → Administración, Ingeniería Informática e Ingeniería en Telecomunicaciones*).
Un coordinador solo ve —en el panel, estudiantes, atenciones, alertas, correos de riesgo e importación— a los
estudiantes de sus carreras; el administrador ve todas. El filtro está centralizado en `lib/scope.ts`
(`getScope` / `requireScope`) y se revalida en cada Server Action. Un coordinador sin carreras asignadas no ve estudiantes.
La lista desplegable **Carrera** del formulario de estudiante sale de este catálogo (el nombre de una carrera no se
edita; para quitarla no puede tener estudiantes).

**Responsable de la atención.** En Atenciones, "Responsable" es una lista desplegable con los coordinadores que
atienden la carrera del estudiante elegido (`lib/coordinadores.ts`); el servidor valida que el elegido corresponda.

**Varias materias por estudiante.** Cada estudiante puede tener 6 o más materias (tabla `Materia`), creadas o editadas
con "+ Agregar materia" en el formulario del estudiante. Cada materia lleva su propio tipo, asistencia (y mínimo),
rendimiento y evaluaciones no rendidas. El **riesgo** del estudiante es el de su peor materia y los motivos indican
de qué materia vienen (`lib/logic.ts`). CSV/Excel: una fila por materia (mismo RUT = mismo estudiante).

**Migración (una vez):** `npx prisma db push` y luego ejecutar `prisma/migrate-materias.sql` en el SQL Editor de
Supabase: pasa la materia/asistencia/rendimiento actuales de cada estudiante a una materia, llena el catálogo de
carreras y deja a las cuentas existentes con todas las carreras (para que nadie pierda acceso mientras el
administrador reparte las suyas). Las columnas antiguas de `Student` se conservan sin uso.

## Alertas emergentes de riesgo

Al entrar a la app aparece arriba a la derecha una notificación
emergente por cada estudiante en riesgo (medio o alto, sin abandono
registrado): *"Alerta — Alumno con riesgo, favor de poder hacer seguimiento
al alumno (nombre)"*. Cada una se cierra con la **×** y desaparece; una vez
cerrada no vuelve a aparecer mientras sigas navegando en esa pestaña
(se recuerda en `sessionStorage`, se reinicia al cerrar la pestaña o abrir
una nueva).

- `lib/risk-alerts.ts` → `getHighRiskStudents()`: calcula la lista en el
  servidor con la misma lógica de riesgo de `lib/logic.ts`.
- `components/RiskAlertToasts.tsx`: dibuja las tarjetas apiladas y maneja
  el cierre.
- Se monta una sola vez en `components/AppShell.tsx`, así que se ve en
  cualquier pantalla protegida (no en `/login`).

## Colores INACAP

La paleta institucional (rojo corporativo `#E30613`, gris carbón `#2B2B2B` y blanco)
está definida como variables CSS al inicio de `app/globals.css` (`--primary`, `--nav`, etc.),
así que se puede ajustar en un solo lugar. Los gráficos usan los mismos colores en
`components/DashboardCharts.tsx`. Los semáforos de riesgo (verde/amarillo/rojo) se mantienen
porque comunican estado, no marca.

## Correo automático de alumnos en riesgo

Cada vez que alguien **inicia sesión** (y como máximo una vez por hora al recargar), la app le envía
un correo con **todos** los estudiantes en riesgo en ese momento (`sendRiskSummaryToUser` en
`lib/alert-email.ts`, disparado desde `components/RiskAlertToasts.tsx`). Si no hay nadie en riesgo,
no se envía nada. El envío se "reclama" con un UPDATE condicional en `User.lastRiskEmailAt`, así que
varias pestañas no duplican el correo.

Además, en **Configuración** se puede indicar un correo de coordinador que recibe un resumen
de alertas *nuevas* (tabla `AlertEmailLog`; no repite al mismo estudiante) y se puede programar
`GET /api/cron/alertas-correo` con `Authorization: Bearer <CRON_SECRET>` para avisar aunque nadie
abra la app.

Requisitos: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` en `.env`
(ver `.env.example`).

## Estructura

```
app/
  page.tsx                 → Panel general (dashboard + KPIs + gráficos)
  estudiantes/
    page.tsx                → Lista de estudiantes
    [rut]/page.tsx           → Ficha con historial (timeline); la dirección lleva el RUT (/estudiantes/12345678-5)
    actions.ts               → Server actions: crear/editar/eliminar
  atenciones/
    page.tsx                 → Lista de atenciones
    actions.ts                → Server actions: crear/editar/eliminar
  alertas/
    page.tsx                  → Alertas automáticas priorizadas
  admin/
    usuarios/                  → Cuentas, carreras y asignaciones (solo administrador)
    bitacora/                  → Bitácora cronológica de actividades (solo administrador)
lib/
  logic.ts                    → Riesgo, alertas y los 8 KPIs (el "cerebro")
  rut.ts                       → Normalizar, validar (módulo 11), formatear y buscar RUT
  bitacora.ts                   → registrarBitacora(): deja constancia de lo relevante
  dates.ts                       → Fechas en día/mes/año
  prisma.ts                    → Cliente de base de datos
components/
  ui.tsx                        → RiskChip, EstadoBadge, Topbar, helpers
  Sidebar.tsx                    → Navegación
  StudentFormModal.tsx             → Modal crear/editar estudiante
  AtencionFormModal.tsx             → Modal crear/editar atención
  DashboardCharts.tsx                → Gráficos (recharts)
prisma/
  schema.prisma                       → Modelos: Student, Atencion, Derivacion
  seed.ts                              → Datos de ejemplo
```

## Cómo agregar lo que falta

El modelo `Derivacion` ya existe en `prisma/schema.prisma`, pero para no
duplicar código en exceso en este scaffold no se implementó su UI. Para
completarla, copia el patrón de `app/atenciones/` (page.tsx + actions.ts +
un `DerivacionFormModal.tsx` calcado de `AtencionFormModal.tsx`) — son
literalmente los mismos cuatro archivos, cambiando los campos del formulario
por los de `Derivacion` (área, estado, notas, fecha de resolución).

Lo mismo aplica para **Reportes** (filtro por rango de fechas + los mismos
`computeKPIs()` de `lib/logic.ts`, ya soporta recibir un subconjunto de
atenciones filtrado por fecha).

La autenticación ya está implementada (ver sección "Autenticación" arriba).
Si más adelante quieres roles distintos ("coordinador" / "director"), agrega
un campo `rol` al modelo `User` en `prisma/schema.prisma` y guárdalo también
en el payload de la sesión (`lib/auth.ts` → `createSessionToken`).

## Producción

- `npm run build && npm start`, o despliega en [Vercel](https://vercel.com)
  (un clic, detecta Next.js automáticamente). Si usas SQLite necesitarás un
  volumen persistente o migrar a Postgres — en plataformas serverless como
  Vercel, Postgres es la opción práctica.


## Tipo de materia y asistencia mínima

Cada estudiante tiene un **Tipo de materia** (se elige al agregar/editar o con las columnas `modalidad` y
`asistenciaMinima` del CSV). Define con cuánta asistencia se aprueba:

| Tipo | Asistencia mínima |
|---|---|
| Electiva presencial | 50 % |
| Práctica | 60 % |
| Semipresencial | 70 % |
| Online | No lleva asistencia (solo se evalúa) |
| Otra | El coordinador escribe el mínimo |
| Sin definir | 75 % (comportamiento anterior) |

El riesgo y las alertas comparan la asistencia con el mínimo de **su** materia: bajo el mínimo = crítica
(riesgo alto); a menos de 10 puntos del mínimo = baja (riesgo medio). En las materias online la asistencia
no cuenta; siguen contando rendimiento y evaluaciones no rendidas. Las reglas viven en `lib/logic.ts` (`MODALIDADES`).

**Excepción "casi en el mínimo":** si una materia está bajo el mínimo pero a **4 puntos o menos** de alcanzarlo
(ej. mínimo 70 % y asistencia entre 66 % y 70 %), el riesgo de esa materia es **medio** y no alto, **a menos que**
tenga **más de 2 evaluaciones no rendidas** (3 o más): ahí rige la regla normal (riesgo alto). Los valores
son `ASISTENCIA_CASI_MINIMO` y `EVALUACIONES_MAX_CASI_MINIMO` en `lib/logic.ts`. Un riesgo asignado manualmente sigue mandando sobre el cálculo.

## Eliminar estudiantes

El administrador y los coordinadores (solo de las carreras que tienen asignadas) pueden eliminar un estudiante
con el botón **Eliminar** de la lista de estudiantes, de su ficha o del formulario de edición (`deleteStudent` en
`app/estudiantes/actions.ts`). En una sola transacción se borran sus materias, atenciones, derivaciones y el registro
de correos de alerta (`AlertEmailLog`); las alertas de pantalla, los avisos emergentes y los correos de riesgo
se calculan a partir de esos datos, por lo que desaparecen automáticamente. La bitácora del administrador se conserva.

## Habilitar / deshabilitar correos (administrador)

En **Administración** (`/admin/usuarios`) cada cuenta tiene un botón **Deshabilitar / Habilitar**. Una cuenta
deshabilitada no puede iniciar sesión, no puede pedir cambio de contraseña, su sesión abierta se cierra
en la siguiente navegación y no recibe correos de la página. Habilitarla la deja usable otra vez, con
la misma contraseña. La cuenta administradora no se puede deshabilitar.

**Base de datos ya en uso:** ejecuta `npx prisma db push` (solo agrega columnas nuevas: `Student.modalidad`,
`Student.asistenciaMinima` y `User.habilitado`, esta última con valor `true` para las cuentas existentes).


## RUT: clave primaria del estudiante

El **RUT** identifica a cada estudiante y es la **clave primaria** de `Student` (`rut`, único). `Materia`, `Atencion`
y `Derivacion` lo referencian como **clave foránea** (`studentRut → Student.rut`, con `ON DELETE CASCADE` y
`ON UPDATE CASCADE`: si se corrige un RUT, el cambio se propaga solo al historial).

- Se guarda **normalizado**: sin puntos, con guion y dígito verificador en mayúscula (`12345678-5`, `7654321-K`); se muestra
  como `12.345.678-5`. Al crear o cambiar un RUT se valida el dígito verificador (módulo 11) y no puede repetirse.
  Reglas en `lib/rut.ts`.
- La **matrícula** sigue existiendo (única, obligatoria en el formulario) pero ya no es la identidad del estudiante.
- La ficha vive en `/estudiantes/<rut>` y muestra el RUT. Si se corrige el RUT estando en la ficha, la página abre la dirección nueva.
- **Búsqueda por RUT** en Estudiantes, Atenciones (`components/AtencionesView.tsx`), Alertas, en el selector de estudiante del
  formulario de atención y en la Bitácora. Se puede escribir con o sin puntos y guion, completo o parcial.
- **Importación CSV:** la columna obligatoria ahora es `rut` (junto con `nombre` y `carrera`); `matricula` es opcional (si falta,
  un estudiante nuevo usa su RUT como matrícula y uno existente conserva la suya). Las exportaciones incluyen la columna `rut`.

**Migración de la base ya en uso (una sola vez, con respaldo):**

1. Ejecuta `prisma/migrate-rut.sql` en el SQL Editor de Supabase (convierte `id` en `rut` y los `studentId` en `studentRut`
   conservando todas las relaciones). Los estudiantes cuya matrícula es un RUT válido lo heredan; el resto queda con un
   RUT provisorio `SIN-RUT-n` que se corrige desde la ficha (Editar datos → RUT). Los comandos para listarlos están en el propio script.
2. `npx prisma db push` (solo crea la tabla nueva `Bitacora`).

Base nueva o de pruebas: `npx prisma db push` y `npm run db:seed` (el seed ya trae RUT válidos).

## Bitácora (administrador)

`/admin/bitacora` (solo `admin@inacapmail.cl`) muestra, en orden cronológico y agrupado por día, lo que ocurre en la página:
quién lo hizo, cuándo (hora de Chile) y qué cambió. Se registra automáticamente:

| Tipo | Eventos |
|---|---|
| Atenciones | atención nueva (con tema, responsable, observaciones, acuerdos), cambios (estado, responsable, tema, fechas, observaciones…), cierre y eliminación |
| Estudiantes | estudiante nuevo, cambios de datos (RUT, carrera, riesgo manual, abandono, materias…) y eliminación |
| Importaciones | resumen de cada importación CSV (creados, actualizados, errores) |
| Cuentas / Carreras | cuentas creadas, habilitadas o deshabilitadas; carreras agregadas, eliminadas o reasignadas |
| Observaciones | notas que el administrador agrega a mano (botón **+ Agregar observación**, opcionalmente ligadas a un RUT) |

Se puede filtrar por texto (RUT, estudiante, coordinador…), tipo y rango de fechas, y ordenar de más reciente a más antiguo o al revés.
La tabla `Bitacora` **no tiene claves foráneas a propósito**: guarda el RUT y el nombre como texto para que el registro
sobreviva aunque el estudiante o la atención se eliminen. Registrar en la bitácora nunca interrumpe la acción del usuario
(`registrarBitacora` captura sus propios errores).

## Fechas

Toda fecha que muestra la página va en **día/mes/año** (`28/11/2026`): lista de atenciones, fichas, bitácora (con hora), cuentas y
Excel. Las funciones están en `lib/dates.ts` (`fmtDate`, `fmtDateTime`). Los campos `<input type="date">` de los formularios
los dibuja el navegador según su idioma (en un navegador en español de Chile aparecen como dd/mm/aaaa); internamente siempre se envían como AAAA-MM-DD.

## Página 404 y errores

Cualquier dirección inexistente (o una ficha de un estudiante eliminado / de una carrera que no atiendes) muestra una pantalla
**404** con botones para volver al panel (`app/not-found.tsx`). Si una página **falla** por un error (base de datos caída, etc.)
se muestra el mismo 404 con el botón *Intentar de nuevo* (`app/error.tsx`); si falla el propio layout, `app/global-error.tsx`.
El detalle técnico queda solo en la consola/registros del servidor.

## Tour guiado

`components/GuidedTour.tsx` recorre la página resaltando cada zona (menú, panel, estudiantes, atenciones, alertas, configuración y,
para el administrador, Administración y Bitácora). Cambia de página solo y abre el menú en el celular.

- Aparece **solo la primera vez** que una cuenta entra desde un navegador (se recuerda en `localStorage`, clave `tour-visto:<correo>`).
- Se repite con el botón **Ver tour guiado** del Panel general (`components/TourLauncher.tsx`).
- Para sumar un paso: agrega `data-tour="mi-zona"` al elemento y un objeto en `buildSteps()`.

## Archivo de ejemplo para importar

`estudiantes-ejemplo.csv` (26 estudiantes, 57 filas, 3 carreras; separador `;`). Se importa con **Estudiantes → Importar desde CSV**.
Importa con la cuenta administradora para que las carreras se creen solas, o crea antes las carreras y asígnalas al coordinador.


## Novedades: eliminación lógica, permisos, paneles individuales y auditoría

**Migración:** `npx prisma db push` (agrega columnas) y, opcionalmente, `prisma/migrate-soft-delete-permisos.sql`
(calcula el tiempo de cierre de los casos ya cerrados).

- **Enlace directo en los correos de alerta** (`lib/alert-email.ts`): botón «Ver el reporte de alertas» y enlace a la ficha de cada
  estudiante. Usa `APP_URL` (o el dominio de Vercel; en el cron conviene definir `APP_URL`). Si el usuario no tiene sesión, el login
  lo devuelve a ese destino (`?next=`, validado en `safeNextPath`). Para el administrador el reporte es `/alertas?vista=riesgo`.
- **Tiempo exacto al cerrar un caso:** `Atencion.tiempoCierreSeg` guarda los segundos entre la creación y el cierre; se congela al cerrar,
  no cambia al editar y se limpia si el caso se reabre. `Atencion.duracionSeg` guarda el valor exacto del cronómetro de la atención.
  Se ve en la ficha, en Atenciones y en el Excel.
- **Eliminación lógica y restauración:** `Student` y `Atencion` llevan `deletedAt/deletedBy/deleteBatch`. Eliminar un estudiante marca también
  sus atenciones con el mismo `deleteBatch`; **Estudiantes → Eliminados** lo restaura junto con esas atenciones (las que ya estaban eliminadas por
  separado siguen eliminadas). **Atenciones → Eliminadas** restaura casos sueltos. Todo filtra por `deletedAt: null` desde `lib/scope.ts`.
- **Permisos granulares** (Administración → Permisos de coordinadores, `lib/permisos.ts`): eliminar/restaurar, importar, exportar y qué bloques del
  panel general ve cada coordinador. Se validan en el servidor (`errorSinPermiso`). Cuentas nuevas: sin permisos; las existentes conservan los suyos.
- **Panel general individual:** cada coordinador ve sus estudiantes (sus carreras) y las métricas de las atenciones donde es responsable. El administrador
  tiene el filtro **Coordinador** para ver el panel de una persona tal como lo ve ella.
- **Alertas del administrador = bitácora de auditoría** (`components/AuditFeed.tsx`, `lib/auditoria.ts`): modificaciones de coordinadores, filtrables por
  coordinador, texto y fechas; avisos emergentes de lo nuevo. «Alertas de riesgo» sigue disponible en su menú.
- **Alertas pendientes eliminadas:** se quitó la opción del menú y las reglas «seguimiento vencido» / «caso sin seguimiento» de `computeAlerts`.
