# Seguimiento — Gestión de Atención Estudiantil

Aplicación web para que coordinadores de carrera registren, den seguimiento y prioricen la atención de estudiantes: casos, riesgo académico, alertas por correo, reportes y auditoría de todo lo que ocurre en la plataforma.

> Pila: **Next.js 14 (App Router) · TypeScript · Prisma · PostgreSQL (Supabase)**

---

## Contenido

1. [Qué hace](#1-qué-hace)
2. [Inicio rápido](#2-inicio-rápido)
3. [Variables de entorno](#3-variables-de-entorno)
4. [Base de datos y migraciones](#4-base-de-datos-y-migraciones)
5. [Roles y permisos](#5-roles-y-permisos)
6. [Autenticación y cuentas](#6-autenticación-y-cuentas)
7. [Módulos de la aplicación](#7-módulos-de-la-aplicación)
8. [Reglas de negocio: riesgo y asistencia](#8-reglas-de-negocio-riesgo-y-asistencia)
9. [Modelo de datos](#9-modelo-de-datos)
10. [Alertas y correos](#10-alertas-y-correos)
11. [Bitácora y auditoría](#11-bitácora-y-auditoría)
12. [Importar y exportar](#12-importar-y-exportar)
13. [Estructura del proyecto](#13-estructura-del-proyecto)
14. [Despliegue](#14-despliegue)
15. [Mantenimiento y puntos de atención](#15-mantenimiento-y-puntos-de-atención)
16. [Cómo extender](#16-cómo-extender)

---

## 1. Qué hace

- **Estudiantes:** ficha por RUT con varias materias, cada una con su asistencia, rendimiento y evaluaciones no rendidas.
- **Atenciones (casos):** registro de cada atención con tipo, tema, responsable, duración, acuerdos, seguimiento y cierre.
- **Riesgo automático:** semáforo verde / amarillo / rojo calculado por materia; el riesgo del estudiante es el de su peor materia.
- **Alertas:** avisos emergentes en pantalla y correos con los alumnos en riesgo.
- **Alcance por carrera:** cada coordinador solo ve las carreras que se le asignan.
- **Panel general:** KPIs y gráficos, individuales por coordinador; reporte en PDF con formato institucional.
- **Administración:** cuentas, carreras, permisos granulares y roles de administrador.
- **Bitácora:** registro cronológico de quién hizo qué y cuándo.
- **Eliminación lógica:** los estudiantes y casos eliminados se pueden restaurar.

---

## 2. Inicio rápido

**Requisitos:** Node.js 18 o superior y una base PostgreSQL (se recomienda [Supabase](https://supabase.com)).

```bash
npm install                 # instala dependencias y genera el cliente de Prisma
cp .env.example .env        # crea tu .env y completa los valores (ver sección 3)
npx prisma db push          # crea las tablas
npm run db:seed             # SOLO en bases nuevas o de prueba: BORRA todo y carga datos de ejemplo
npm run dev                 # http://localhost:3000
```

> ⚠️ `db:seed` **elimina todos los datos existentes**. No lo ejecutes en una base con información real.

### Scripts disponibles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compilar y ejecutar en producción |
| `npm run db:push` | Sincroniza el esquema de Prisma con la base |
| `npm run db:seed` | Carga datos de ejemplo (**borra todo antes**) |
| `npm run db:admin` | Crea o habilita la cuenta administradora, sin tocar otros datos |
| `npm run db:super` | Crea o habilita la cuenta del super administrador, sin tocar otros datos |

### Cuentas de ejemplo del seed

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `ADMIN_EMAIL` (por defecto `admin@inacapmail.cl`) | `ADMIN_PASSWORD` (por defecto `admin2026`) |
| Coordinadora | `paula.vidal@inacapmail.cl` | `inacap2026` |
| Coordinadora | `ana.fernandez@inacapmail.cl` | `inacap2026` |

Son solo para desarrollo. **No uses estas contraseñas en producción.**

---

## 3. Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `DATABASE_URL` | Sí | Conexión a PostgreSQL (con *pooler* en Supabase). |
| `DIRECT_URL` | Sí | Conexión directa, la usa Prisma para `db push`. |
| `AUTH_SECRET` | Sí | Firma las cookies de sesión y deriva la clave que cifra las contraseñas temporales. Larga y aleatoria. |
| `APP_URL` | Recomendada | URL base de los enlaces en correos. Si falta, se deduce de la petición o de las variables de Vercel. Imprescindible para el cron. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Para correos | Servidor de correo saliente. Puerto 465 usa TLS; otros usan STARTTLS (por defecto 587). |
| `SMTP_FROM` | No | Remitente; si falta se usa `SMTP_USER`. |
| `CRON_SECRET` | Para el cron | Token del endpoint `/api/cron/alertas-correo`. Sin él, el endpoint responde 401. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Solo scripts | Cuenta administradora que crean `db:seed` y `db:admin`. |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | Solo scripts | Cuenta que crea `db:super`. El correo debe estar en `SUPER_ADMIN_EMAILS` (`lib/auth.ts`). |

> ⚠️ **Cambiar `AUTH_SECRET`** cierra todas las sesiones abiertas e inutiliza las contraseñas temporales pendientes (habrá que generar nuevas).

El archivo `.env` está en `.gitignore`. Nunca lo subas al repositorio.

---

## 4. Base de datos y migraciones

### Base nueva

```bash
npx prisma db push
npm run db:seed          # opcional, solo si quieres datos de ejemplo
npm run db:super         # crea al super administrador
```

### Base ya en uso (Supabase)

No uses `db:seed`. Aplica los cambios con `npx prisma db push` y, cuando corresponda, ejecuta los scripts SQL de `prisma/` en el **SQL Editor** de Supabase. Son históricos: solo hacen falta si tu base viene de una versión anterior.

| Script | Para qué sirve | Cuándo |
|---|---|---|
| `migrate-asistencia.sql` | Convierte `inasistencias` (faltas) en `asistencia` (%). | **Antes** de `db push`; `db push` perdería los datos. |
| `migrate-materias.sql` | Pasa la materia de cada estudiante a la tabla `Materia`, llena el catálogo de carreras y deja a las cuentas existentes con todas las carreras. | Una vez, después de `db push`. |
| `migrate-rut.sql` | Cambia la clave primaria del estudiante a `rut`. Los RUT inválidos quedan como `SIN-RUT-n` para corregir desde la ficha. | Una vez, **con respaldo**. |
| `migrate-soft-delete-permisos.sql` | Calcula `tiempoCierreSeg` de casos ya cerrados; opcionalmente quita permisos a cuentas existentes. | Opcional, después de `db push`. |
| `migrate-duracion-time.sql` | Pasa la duración de la atención a tipo `time` (HH:MM:SS) conservando datos. | **Antes** de `db push`. |
| `migrate-temp-password.sql` | Agrega `tempPassword` y `tempPasswordAt` a `User`. | Equivale a `db push`. |
| `migrate-super-admin.sql` | Agrega `esAdmin` a `User`. | Equivale a `db push`. |
| `migrate-admins-a-base-de-datos.sql` | Marca como administradores a las cuentas que antes lo eran por estar fijas en el código. | Una vez, **antes de desplegar** la versión con super administrador. **Revisa los correos del script** antes de ejecutarlo. |

> Las columnas antiguas de `Student` (`seccion`, `asistencia`, `modalidad`, `asistenciaMinima`, `rendimiento`, `evaluacionesPerdidas`) siguen en el esquema sin uso, para que `db push` no borre datos. Se pueden eliminar una vez verificada la migración a `Materia`.

---

## 5. Roles y permisos

Hay tres roles. **El rol se lee de la base de datos en cada petición** (`lib/session.ts`), no de la cookie: si se quita, deja de valer al instante.

| Capacidad | Coordinador | Administrador | Super administrador |
|---|:-:|:-:|:-:|
| Ver estudiantes y casos de sus carreras | ✅ | — | — |
| Ver **todas** las carreras | ❌ | ✅ | ✅ |
| Crear/editar estudiantes y atenciones | ✅ (sus carreras) | ✅ | ✅ |
| Eliminar/restaurar, importar, exportar | Solo con permiso | ✅ | ✅ |
| Crear coordinadores, carreras y permisos | ❌ | ✅ | ✅ |
| Ver bitácora y descargar reportes PDF | ❌ | ✅ | ✅ |
| Configurar notificaciones de alertas | ❌ | ✅ | ✅ |
| Reiniciar/deshabilitar a **otros administradores** | ❌ | ❌ | ✅ |
| Dar o quitar el rol de administrador | ❌ | ❌ | ✅ |

**Reglas importantes**

- El **super administrador** es el único rol fijo en el código: `SUPER_ADMIN_EMAILS` en `lib/auth.ts`. Nadie puede quitárselo, dárselo ni administrar su cuenta desde la página.
- Los **administradores** son cuentas con `User.esAdmin = true`, asignadas por el super administrador en *Administración → Administradores* (`/admin/super`).
- Un coordinador sin carreras asignadas no ve estudiantes.
- La autorización real se hace en el servidor (páginas y Server Actions). El `middleware.ts` solo verifica que exista una sesión válida.

### Permisos granulares de coordinadores

Se gestionan en *Administración → Permisos de coordinadores* (`lib/permisos.ts`) y se validan siempre en el servidor:

- **Eliminar y restaurar** estudiantes y casos.
- **Importar** estudiantes desde CSV.
- **Exportar** a Excel o CSV.
- **Bloques del panel general** que se le ocultan (indicadores y gráficos).

Las cuentas nuevas se crean **sin permisos**; las existentes antes de esta función conservan los suyos.

---

## 6. Autenticación y cuentas

- **Dominios permitidos:** `@inacapmail.cl` e `@inacap.cl` (`ALLOWED_EMAIL_DOMAINS` en `lib/auth.ts`).
- **No hay registro público.** Las cuentas las crea un administrador en *Administración → Nuevo coordinador*.
- **Sesión:** cookie `httpOnly`, `sameSite=lax`, `secure` en producción, firmada con HMAC-SHA256 (`AUTH_SECRET`) y con vigencia de **7 días**.
- **Contraseñas:** hash `bcryptjs`.
- **Política de contraseñas** (`lib/password-policy.ts`): mínimo 8 caracteres con mayúscula, minúscula, número y símbolo. Se valida en el servidor y los formularios muestran los requisitos en vivo.

### Contraseña temporal (cuentas nuevas)

1. Al crear la cuenta se genera una contraseña aleatoria de 12 caracteres y se envía por correo.
2. Si el correo no sale, el panel la muestra para entregarla manualmente.
3. Al iniciar sesión con ella, el usuario va a **Mi perfil** a definir la suya; la temporal se borra.
4. Se guarda **cifrada con AES-256-GCM** (clave derivada de `AUTH_SECRET`). El administrador puede consultarla mientras siga vigente con *Ver contraseña*, y cada consulta queda en la bitácora.
5. *Nueva contraseña temporal* genera otra en cualquier momento.

### Recuperación de contraseña

Tras **3 intentos fallidos** (`User.failedAttempts`, guardado en base de datos) el login ofrece *Cambiar contraseña*. Envía al correo un enlace de **1 hora y un solo uso**; solo se guarda su hash. La página `/cambiar-password` pide la contraseña nueva dos veces.

### Deshabilitar cuentas

*Administración → Cuentas de usuarios → Deshabilitar* impide iniciar sesión y pedir cambio de contraseña, cierra la sesión abierta en la siguiente navegación y detiene los correos a esa cuenta. Habilitarla la deja como estaba. El super administrador no puede deshabilitarse.

---

## 7. Módulos de la aplicación

La navegación es de dos niveles: **módulos** en la barra superior y **vistas** del módulo en el menú lateral (`?vista=...`). Se define en `lib/nav.ts` y filtra por rol y permiso.

| Módulo | Ruta | Vistas | Visible para |
|---|---|---|---|
| **Panel general** | `/` | Resumen, Indicadores, Estadísticas | Todos |
| **Estudiantes** | `/estudiantes` | Todos, por área, por carrera, Eliminados* | Todos |
| **Ficha del estudiante** | `/estudiantes/[rut]` | Historial y línea de tiempo | Todos (según alcance) |
| **Atenciones** | `/atenciones` | Todas, por área, carrera, estudiante, estado | Todos |
| **Alertas** | `/alertas` | Coordinador: todas / riesgo alto / riesgo medio. Administrador: modificaciones de coordinadores (auditoría) y alertas de riesgo | Todos |
| **Configuración** | `/configuracion` | Notificaciones de alertas por correo | Administrador |
| **Administración** | `/admin/usuarios` | Carreras, carreras por coordinador, permisos, nuevo coordinador, cuentas, fichas y reportes | Administrador |
| **Bitácora** | `/admin/bitacora` | Actividad reciente, registros por usuario, historial de acciones | Administrador |
| **Administradores** | `/admin/super` | Dar/quitar rol de administrador | Super administrador |
| **Mi perfil** | `/perfil` | Datos y cambio de contraseña | Todos (desde el avatar) |

\* *Eliminados* requiere el permiso de eliminar.

Otros comportamientos:

- **Panel individual:** cada coordinador ve sus estudiantes y las métricas de las atenciones donde es responsable. El administrador puede filtrar por coordinador para ver el panel tal como lo ve esa persona.
- **Reporte PDF** (`GET /api/reportes/panel?coordinador=<id>|global|todos`, solo administrador): ficha de una cuenta, panel global, o todos en un solo archivo, con formato institucional INACAP.
- **Tour guiado** (`components/GuidedTour.tsx`): aparece la primera vez que una cuenta entra desde un navegador y se repite con *Ver tour guiado*. Para sumar un paso, agrega `data-tour="mi-zona"` al elemento y un objeto en `buildSteps()`.
- **Fechas** siempre en día/mes/año (`lib/dates.ts`).
- **Errores:** 404 personalizado (`app/not-found.tsx`), `app/error.tsx` con *Intentar de nuevo* y `app/global-error.tsx` si falla el layout.

---

## 8. Reglas de negocio: riesgo y asistencia

Toda la lógica vive en `lib/logic.ts`.

### Tipo de materia y asistencia mínima

| Tipo | Asistencia mínima |
|---|---|
| Electiva presencial | 50 % |
| Práctica | 60 % |
| Semipresencial | 70 % |
| Online | No lleva asistencia (solo rendimiento y evaluaciones) |
| Otra | La escribe el coordinador |
| Sin definir | 75 % |

### Cálculo del riesgo

Cada materia se evalúa por separado y **el riesgo del estudiante es el de su peor materia**.

| Factor | Riesgo **medio** (amarillo) | Riesgo **alto** (rojo) |
|---|---|---|
| Asistencia | A menos de 10 puntos del mínimo | Bajo el mínimo |
| Rendimiento | Medio | Bajo |
| Evaluaciones no rendidas | 1 | 2 o más |
| Casos abiertos simultáneos | 2 | 3 o más |

**Excepción «casi en el mínimo»:** si la asistencia está bajo el mínimo pero a **4 puntos o menos** de alcanzarlo (p. ej. mínimo 70 %, asistencia entre 66 % y 70 %), la materia queda en riesgo **medio**, salvo que tenga **3 o más evaluaciones no rendidas** (ahí rige la regla normal). Constantes: `ASISTENCIA_CASI_MINIMO` y `EVALUACIONES_MAX_CASI_MINIMO`.

**Otras reglas**

- Un **riesgo manual** (`Student.riesgoManual`) siempre manda sobre el cálculo.
- Los estudiantes con **abandono** registrado no generan alertas.
- Las alertas de pantalla son: *Asistencia baja*, *Bajo rendimiento académico* y *Evaluaciones no rendidas*.

---

## 9. Modelo de datos

Definido en `prisma/schema.prisma`.

| Modelo | Descripción |
|---|---|
| `User` | Cuentas: credenciales, `habilitado`, `esAdmin`, permisos, contraseña temporal cifrada, intentos fallidos y carreras asignadas. |
| `Carrera` | Catálogo de carreras con `area` opcional. Alimenta el selector de estudiantes y la asignación a coordinadores. |
| `Student` | Estudiante. **Clave primaria: `rut`** normalizado (`12345678-5`). `matricula` es única pero ya no es la identidad. |
| `Materia` | Materias de un estudiante (6 o más), cada una con modalidad, asistencia %, rendimiento y evaluaciones perdidas. Única por `(studentRut, nombre)`. |
| `Atencion` | Caso: tipo, tema, responsable, duración (`time`), estado (`abierto` / `seguimiento` / `cerrado`), seguimiento y cierre. |
| `Derivacion` | Derivaciones a otras áreas. El modelo existe, pero **no tiene interfaz** todavía. |
| `AlertSettings` | Configuración global de correos de alerta (una sola fila, `id = "global"`). |
| `AlertEmailLog`, `CoordinatorAlertLog` | Evitan repetir el mismo aviso por correo; se limpian cuando el estudiante deja de estar en riesgo. |
| `Bitacora` | Registro de auditoría. **Sin claves foráneas a propósito**: guarda RUT y nombre como texto para sobrevivir a eliminaciones. |

### RUT

- Se guarda normalizado (sin puntos, con guion, DV en mayúscula) y se muestra como `12.345.678-5`.
- Se valida el dígito verificador (módulo 11) y no puede repetirse (`lib/rut.ts`).
- `Materia`, `Atencion` y `Derivacion` lo referencian con `ON UPDATE CASCADE` y `ON DELETE CASCADE`: corregir un RUT se propaga al historial.
- La búsqueda por RUT funciona con o sin puntos y guion, completo o parcial.

### Eliminación lógica

`Student` y `Atencion` llevan `deletedAt`, `deletedBy` y `deleteBatch`. Al eliminar un estudiante, sus atenciones se marcan con el mismo `deleteBatch`; al restaurarlo (*Estudiantes → Eliminados*) vuelven solo esas, no las que ya estaban eliminadas por separado. Todas las consultas filtran por `deletedAt: null` desde `lib/scope.ts`.

### Tiempos de atención

- `Atencion.duracion`: duración exacta del cronómetro (HH:MM:SS).
- `Atencion.tiempoCierreSeg`: segundos entre creación y cierre. Se congela al cerrar y se limpia si el caso se reabre.

---

## 10. Alertas y correos

### Avisos emergentes

Al entrar, aparece una notificación por cada estudiante en riesgo (medio o alto, sin abandono). Se cierra con **×** y no vuelve en esa pestaña (`sessionStorage`). Componente: `components/RiskAlertToasts.tsx`.

### Correo al iniciar sesión

Cada usuario recibe un correo con **todos** los estudiantes en riesgo de su alcance, como máximo **una vez por hora** (`User.lastRiskEmailAt`, con `UPDATE` condicional para que varias pestañas no dupliquen el envío). Si no hay nadie en riesgo, no se envía nada.

### Correos programados (cron)

En *Configuración* se define un correo de coordinador y, opcionalmente, notificar a **todos** los coordinadores habilitados, cada uno solo con sus carreras. Para que se envíen sin que nadie abra la app, programa un cron externo:

```http
GET /api/cron/alertas-correo
Authorization: Bearer <CRON_SECRET>
```

> `vercel.json` **no** trae un cron configurado. Agrégalo en Vercel Cron o usa un servicio externo (p. ej. cron-job.org) y define `APP_URL`.

Los correos incluyen un botón al reporte de alertas y enlaces a cada ficha. Si el destinatario no tiene sesión, el login lo devuelve a ese destino (`?next=`, validado por `safeNextPath`).

---

## 11. Bitácora y auditoría

`/admin/bitacora` muestra, agrupado por día y con hora de Chile, quién hizo qué. Se registra automáticamente (`lib/bitacora.ts`):

| Tipo | Eventos |
|---|---|
| Atenciones | Creación, cambios (estado, responsable, tema, fechas…), cierre y eliminación |
| Estudiantes | Alta, cambios de datos (RUT, carrera, riesgo manual, abandono, materias) y eliminación |
| Importaciones | Resumen de cada importación (creados, actualizados, errores) |
| Cuentas y carreras | Cuentas creadas, habilitadas o deshabilitadas, consultas de contraseña temporal, carreras agregadas, eliminadas o reasignadas, cambios de rol |
| Observaciones | Notas que el administrador agrega a mano, opcionalmente ligadas a un RUT |

Se puede filtrar por texto, tipo y rango de fechas, y ordenar en ambos sentidos. Registrar en la bitácora **nunca interrumpe** la acción del usuario: `registrarBitacora` captura sus propios errores.

En *Alertas*, el administrador ve además un feed de **modificaciones de coordinadores** (`components/AuditFeed.tsx`) con avisos emergentes de lo nuevo.

---

## 12. Importar y exportar

### Importación CSV (`Estudiantes → Importar desde CSV`)

- Requiere el permiso *Importar* (el administrador siempre lo tiene).
- Columnas obligatorias: `rut`, `nombre`, `carrera`. `matricula` es opcional (si falta, un estudiante nuevo usa su RUT).
- **Una fila por materia:** el mismo RUT en varias filas es un mismo estudiante con varias materias.
- Columnas de materia: `asistencia` (acepta `85`, `85%` o `85,5`), `modalidad` y `asistenciaMinima`.
- El administrador crea las carreras que falten al importar; un coordinador solo puede importar a sus carreras.
- Cada importación queda resumida en la bitácora.

Código: `components/StudentCSVImport.tsx`, `app/estudiantes/import-actions.ts`, `lib/csv.ts`.

### Exportación

*Estudiantes → Exportar* genera Excel o CSV (requiere el permiso *Exportar*). Incluye la columna `rut` (`lib/xlsx.ts`, `components/StudentExport.tsx`).

---

## 13. Estructura del proyecto

```
app/
  page.tsx                     Panel general (KPIs y gráficos)
  estudiantes/                 Lista, ficha [rut], acciones e importación
  atenciones/                  Lista y acciones
  alertas/                     Alertas de riesgo y feed de auditoría
  configuracion/               Notificaciones por correo
  admin/
    usuarios/                  Cuentas, carreras, permisos
    bitacora/                  Bitácora (administrador)
    super/                     Roles de administrador (super administrador)
  login/, cambiar-password/    Acceso y recuperación
  perfil/                      Datos y contraseña propios
  api/
    reportes/panel/            Reporte PDF
    cron/alertas-correo/       Correos programados
components/                    Interfaz (formularios, tablas, gráficos, tour)
lib/
  auth.ts                      Cookies firmadas, dominios, super administrador
  session.ts                   Sesión validada contra la base
  scope.ts                     Alcance por carrera y permisos (filtro central)
  permisos.ts, roles.ts        Permisos granulares y etiquetas de rol
  logic.ts                     Riesgo, alertas y KPIs
  panel.ts, dashboard-extra.ts Datos del panel general
  alert-email.ts, mailer.ts    Correos de alerta y SMTP
  password-*.ts, temp-password.ts  Política, recuperación y temporales
  bitacora.ts, auditoria.ts    Registro y lectura de auditoría
  rut.ts, dates.ts, duration.ts, csv.ts, xlsx.ts  Utilidades
  reporte/                     Generación del PDF institucional
prisma/
  schema.prisma                Esquema de la base
  seed.ts                      Datos de ejemplo (borra todo)
  create-admin.ts, create-super-admin.ts  Scripts de cuentas
  migrate-*.sql                Migraciones históricas
middleware.ts                  Exige sesión en todas las rutas privadas
```

---

## 14. Despliegue

Recomendado: **Vercel** (aplicación) + **Supabase** (PostgreSQL).

1. Crea el proyecto en Supabase y copia `DATABASE_URL` (pooler) y `DIRECT_URL`.
2. Define en Vercel todas las variables de la [sección 3](#3-variables-de-entorno).
3. Ejecuta `npx prisma db push` contra la base (y las migraciones SQL si aplican).
4. Crea al super administrador: `SUPER_ADMIN_PASSWORD="..." npm run db:super`.
5. Despliega. Vercel detecta Next.js (`vercel.json` ya lo indica).
6. Programa el cron de correos si lo necesitas.

En otros servidores: `npm run build && npm start`.

---

## 15. Mantenimiento y puntos de atención

**Pendientes recomendados**

- **Carpeta `prisma/` con código duplicado.** Contiene copias antiguas de la aplicación (`prisma/app`, `prisma/components`, `prisma/lib`, `prisma/prisma/`, un `seed.ts` y un `schema.prisma` extra, además de archivos `tsconfig.tsbuildinfo`). El código vigente está en la raíz; conviene eliminar esas copias para no editar el archivo equivocado.
- **Migraciones manuales.** Se combinan `db push` y scripts SQL sin historial. Migrar a `prisma migrate` daría reproducibilidad entre ambientes.
- **Sin pruebas automáticas.** La lógica de riesgo (`lib/logic.ts`) y de alcance (`lib/scope.ts`) es la más crítica y la mejor candidata a tests.
- **Falta un archivo `.env.example`** que acompañe esta documentación.
- **Super administrador fijo en el código.** Cambiarlo requiere editar `SUPER_ADMIN_EMAILS` y volver a desplegar.
- **Correos fijos en mensajes.** Algunos textos de error mencionan una dirección de administrador escrita a mano en `app/login/actions.ts`.

**Seguridad**

- El contador de 3 intentos fallidos solo habilita el cambio de contraseña: **no bloquea** nuevos intentos. Considera un bloqueo temporal o límite de intentos por IP.
- El login indica si una cuenta existe o no. Un mensaje genérico evitaría revelar qué correos están registrados.
- Las contraseñas temporales son **recuperables** por el administrador mientras estén vigentes (cifradas, con auditoría). Es una decisión de diseño; evalúa si se ajusta a tu política.
- La aplicación maneja datos personales de estudiantes: revisa el cumplimiento de la normativa chilena de protección de datos y limita el acceso a la base y a los respaldos.

---

## 16. Cómo extender

- **Nueva regla de riesgo:** edita `computeRisk` y `computeAlerts` en `lib/logic.ts`.
- **Nuevo tipo de materia:** agrega una entrada a `MODALIDADES` en `lib/logic.ts`.
- **Nuevo permiso para coordinadores:** suma la clave en `lib/permisos.ts` y la columna en `User`, valídalo con `errorSinPermiso` en la acción del servidor y, si corresponde, en `lib/nav.ts` con `perm`.
- **Nuevo bloque del panel:** agrégalo a `PANEL_BLOQUES` en `lib/permisos.ts` y renderízalo en `components/DashboardPanels.tsx` o `DashboardCharts.tsx`.
- **Nueva vista en el menú:** añade un `SubItem` al módulo en `lib/nav.ts`.
- **Derivaciones:** el modelo ya existe en el esquema. Copia el patrón de `app/atenciones/` (página + acciones + modal de formulario) cambiando los campos.
- **Colores institucionales:** son variables CSS al inicio de `app/globals.css` (`--primary`, `--nav`, etc.); los gráficos usan los mismos tonos.
