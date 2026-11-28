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

## Autenticación y cuentas

- Solo se puede iniciar sesión con correos **`@inacapmail.cl`** (`lib/auth.ts`).
- **No hay registro público.** Las cuentas de coordinadores nuevos las crea
  `admin@inacapmail.cl` desde **Administración** (`/admin/usuarios`, visible solo para esa
  cuenta; se revalida en el middleware y en cada acción del servidor). Al crear una cuenta
  se envía al coordinador un correo con un enlace (72 h, un solo uso) para que defina su
  contraseña; si el correo no sale, el panel muestra el enlace para compartirlo. Cada fila
  tiene "Enviar enlace de contraseña" para emitir uno nuevo.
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
de qué materia vienen (`lib/logic.ts`). CSV/Excel: una fila por materia (misma matrícula = mismo estudiante).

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
  cualquier pantalla protegida (no en `/login` ni `/registro`).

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
    [id]/page.tsx            → Ficha con historial (timeline)
    actions.ts               → Server actions: crear/editar/eliminar
  atenciones/
    page.tsx                 → Lista de atenciones
    actions.ts                → Server actions: crear/editar/eliminar
  alertas/
    page.tsx                  → Alertas automáticas priorizadas
lib/
  logic.ts                    → Riesgo, alertas y los 8 KPIs (el "cerebro")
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

## Habilitar / deshabilitar correos (administrador)

En **Administración** (`/admin/usuarios`) cada cuenta tiene un botón **Deshabilitar / Habilitar**. Una cuenta
deshabilitada no puede iniciar sesión, no puede pedir cambio de contraseña, su sesión abierta se cierra
en la siguiente navegación y no recibe correos de la página. Habilitarla la deja usable otra vez, con
la misma contraseña. La cuenta administradora no se puede deshabilitar.

**Base de datos ya en uso:** ejecuta `npx prisma db push` (solo agrega columnas nuevas: `Student.modalidad`,
`Student.asistenciaMinima` y `User.habilitado`, esta última con valor `true` para las cuentas existentes).
