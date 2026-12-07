import { prisma } from "@/lib/prisma";
import { getHighRiskStudents, RiskyStudent } from "@/lib/risk-alerts";
import { isSmtpConfigured, sendMail } from "@/lib/mailer";
import { getScopeForUser } from "@/lib/scope";
import { isAdminUser } from "@/lib/auth";
import { formatRut } from "@/lib/rut";
import { SIN_AREA } from "@/lib/segmentos";
import { getAppUrlSafe } from "@/lib/password-reset";

export type SendResult = { ok: boolean; sent: number; message: string };

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function getAlertSettings() {
  try {
    return await prisma.alertSettings.findUnique({ where: { id: "global" } });
  } catch (e) {
    // Si todavía no se ejecutó `npx prisma db push` (falta la columna notifyAllCoordinators), la app sigue funcionando como antes.
    console.error("No se pudo leer AlertSettings completo. Ejecuta `npx prisma db push`.", e);
    const old = await prisma.alertSettings.findUnique({ where: { id: "global" }, select: { id: true, emailEnabled: true, coordinatorEmail: true, updatedAt: true } });
    return old ? { ...old, notifyAllCoordinators: false } : null;
  }
}

/** carrera → área (para agrupar los estudiantes del correo por área). */
async function getAreaMap(): Promise<Map<string, string>> {
  try {
    const rows = await prisma.carrera.findMany({ select: { nombre: true, area: true } });
    return new Map(rows.map((r) => [r.nombre, r.area?.replace(/\s+/g, " ").trim() || SIN_AREA]));
  } catch {
    return new Map();
  }
}

/**
 * Arma el correo de alertas. Los estudiantes se agrupan por ÁREA (la de su carrera), con el riesgo alto primero.
 * `saludo` personaliza el correo cuando va dirigido a un coordinador en particular.
 */
async function buildEmail(students: RiskyStudent[], opts: { saludo?: string; esAdmin?: boolean } = {}) {
  const areas = await getAreaMap();
  const areaDe = (s: RiskyStudent) => areas.get(s.carrera) ?? SIN_AREA;
  const nivel = (n: string) => (n === "rojo" ? "Riesgo ALTO" : "Riesgo medio");
  const orden = (a: RiskyStudent, b: RiskyStudent) => (a.nivel === b.nivel ? a.nombre.localeCompare(b.nombre, "es") : a.nivel === "rojo" ? -1 : 1);

  // Enlaces directos: el botón lleva al reporte de alertas y cada estudiante a su ficha. Si el usuario aún no inició sesión,
  // la página le pide entrar y luego lo deja exactamente ahí (parámetro ?next=, ver middleware.ts y app/login/actions.ts).
  // Para el administrador el reporte de riesgo es /alertas?vista=riesgo (su vista por defecto es la bitácora de modificaciones).
  const base = getAppUrlSafe();
  const reporteUrl = base ? `${base}${opts.esAdmin ? "/alertas?vista=riesgo" : "/alertas"}` : "";
  const fichaUrl = (s: RiskyStudent) => (base ? `${base}/estudiantes/${encodeURIComponent(s.rut)}` : "");

  const porArea = new Map<string, RiskyStudent[]>();
  for (const s of students) porArea.set(areaDe(s), [...(porArea.get(areaDe(s)) ?? []), s]);
  const grupos = [...porArea.entries()]
    .map(([area, list]) => ({ area, list: [...list].sort(orden) }))
    .sort((a, b) => (a.area === SIN_AREA ? 1 : b.area === SIN_AREA ? -1 : a.area.localeCompare(b.area, "es")));
  const conAreas = grupos.length > 1 || (grupos.length === 1 && grupos[0].area !== SIN_AREA);

  const subject = `Alerta: ${students.length} estudiante(s) con riesgo requieren seguimiento`;
  const intro = `${opts.saludo ? `Hola ${opts.saludo}. ` : ""}${opts.esAdmin ? "Estas son las alertas de todas las áreas" : "Estas son las alertas de las carreras que atiendes"} — alumnos con riesgo, favor de hacer seguimiento:`;

  const text =
    intro + "\n\n" +
    grupos.map((g) => (conAreas ? `${g.area.toUpperCase()}\n` : "") + g.list.map((s) => `• ${s.nombre} (RUT ${formatRut(s.rut)}, ${s.carrera}) — ${nivel(s.nivel)}${fichaUrl(s) ? `\n  Ficha: ${fichaUrl(s)}` : ""}`).join("\n")).join("\n\n") +
    (reporteUrl ? `\n\nVer el reporte de alertas: ${reporteUrl}` : "");

  const fila = (s: RiskyStudent) => {
    const url = fichaUrl(s);
    const nombre = url ? `<a href="${esc(url)}" style="color:#2b2b2b;text-decoration:underline"><b>${esc(s.nombre)}</b></a>` : `<b>${esc(s.nombre)}</b>`;
    return (
      `<tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6e6">${nombre}<br><span style="color:#6b6b6b;font-size:12px">RUT ${esc(formatRut(s.rut))} · ${esc(s.carrera)}</span></td>` +
      `<td style="padding:8px 10px;border-bottom:1px solid #e6e6e6;color:${s.nivel === "rojo" ? "#E30613" : "#8A6100"};font-weight:600;white-space:nowrap">${nivel(s.nivel)}</td></tr>`
    );
  };
  const bloques = grupos
    .map((g) =>
      (conAreas ? `<div style="margin:16px 0 6px;font-weight:700;font-size:13px;color:#2b2b2b;text-transform:uppercase;letter-spacing:.04em">${esc(g.area)} <span style="color:#6b6b6b;font-weight:400">· ${g.list.length}</span></div>` : "") +
      `<table style="width:100%;border-collapse:collapse;font-size:14px">${g.list.map(fila).join("")}</table>`
    )
    .join("");
  const boton = reporteUrl
    ? `<p style="margin:20px 0 4px"><a href="${esc(reporteUrl)}" style="background:#E30613;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block">Ver el reporte de alertas</a></p>` +
      `<p style="margin:6px 0 0;color:#6b6b6b;font-size:12px">Si el botón no funciona, copia este enlace: <a href="${esc(reporteUrl)}" style="color:#6b6b6b">${esc(reporteUrl)}</a></p>`
    : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#2b2b2b">
  <div style="background:#E30613;color:#fff;padding:14px 18px;font-weight:700;font-size:16px">Alerta — Seguimiento estudiantil</div>
  <div style="padding:16px 18px;border:1px solid #e6e6e6;border-top:none">
    <p style="margin:0 0 4px">${esc(intro)}</p>
    ${bloques}
    ${boton}
  </div></div>`;
  return { subject, text, html };
}

/**
 * Envía al coordinador un resumen con los estudiantes en riesgo que aún no se le
 * han avisado (o cuyo nivel subió). Si `force` es true reenvía a todos los que
 * están en riesgo, ignorando el registro de envíos previos.
 */
export async function sendRiskAlertEmail(opts: { force?: boolean } = {}): Promise<SendResult> {
  const settings = await getAlertSettings();
  if (!settings?.emailEnabled) return { ok: true, sent: 0, message: "El envío por correo está desactivado." };
  if (!settings.coordinatorEmail) return { ok: false, sent: 0, message: "Falta el correo del coordinador." };
  if (!isSmtpConfigured()) return { ok: false, sent: 0, message: "SMTP no configurado en el servidor (.env)." };

  // Si ese correo pertenece a una cuenta deshabilitada, no se le envían avisos.
  const cuenta = await prisma.user.findUnique({ where: { email: settings.coordinatorEmail.toLowerCase() }, select: { id: true, nombre: true, email: true, habilitado: true, esAdmin: true } });
  if (cuenta && !cuenta.habilitado) return { ok: true, sent: 0, message: "El correo del coordinador pertenece a una cuenta deshabilitada." };
  // Si el envío a todos los coordinadores está activo, esa persona ya recibe sus alertas por ese medio (evita el correo doble).
  if (cuenta && settings.notifyAllCoordinators && !opts.force) return { ok: true, sent: 0, message: "Esa persona ya recibe las alertas como coordinador." };

  // Si ese correo es de un coordinador con cuenta, solo se le avisa de los alumnos de SUS carreras.
  // (Un correo sin cuenta, o el del administrador, recibe todos.)
  const risky = await getHighRiskStudents(cuenta ? await getScopeForUser(cuenta) : undefined);
  const log = await prisma.alertEmailLog.findMany();
  const logMap = new Map(log.map((l) => [l.studentRut, l.nivel]));

  // Quien ya no está en riesgo se olvida, para volver a avisar si reincide.
  const riskyIds = new Set(risky.map((s) => s.rut));
  const stale = log.filter((l) => !riskyIds.has(l.studentRut)).map((l) => l.studentRut);
  if (stale.length) await prisma.alertEmailLog.deleteMany({ where: { studentRut: { in: stale } } });

  const pending = opts.force
    ? risky
    : risky.filter((s) => {
        const prev = logMap.get(s.rut);
        return !prev || (prev === "amarillo" && s.nivel === "rojo");
      });
  if (pending.length === 0) return { ok: true, sent: 0, message: "No hay alertas nuevas que enviar." };

  pending.sort((a, b) => (a.nivel === b.nivel ? a.nombre.localeCompare(b.nombre) : a.nivel === "rojo" ? -1 : 1));
  try {
    await sendMail({ to: settings.coordinatorEmail, ...(await buildEmail(pending, { esAdmin: !cuenta || isAdminUser(cuenta) })) });
  } catch (e) {
    return { ok: false, sent: 0, message: `No se pudo enviar el correo: ${(e as Error).message}` };
  }
  await Promise.all(
    pending.map((s) =>
      prisma.alertEmailLog.upsert({
        where: { studentRut: s.rut },
        create: { studentRut: s.rut, nivel: s.nivel },
        update: { nivel: s.nivel, sentAt: new Date() },
      })
    )
  );
  return { ok: true, sent: pending.length, message: `Correo enviado a ${settings.coordinatorEmail} (${pending.length} alerta(s)).` };
}

/**
 * Envía al usuario que entró a la app un correo con TODOS los estudiantes que están
 * en riesgo en este momento (no solo los nuevos). No envía nada si no hay nadie en riesgo.
 *
 * `throttleMinutes` evita repetir el correo en cada recarga de página: se registra la hora
 * del último envío en `User.lastRiskEmailAt` y el "reclamo" se hace con un UPDATE condicional,
 * así dos pestañas abiertas a la vez no mandan el correo dos veces. Al iniciar sesión ese campo
 * se pone en null, por lo que cada inicio de sesión dispara un correo.
 */
export async function sendRiskSummaryToUser(user: { id: string; email: string; nombre: string }, opts: { throttleMinutes?: number } = {}): Promise<SendResult> {
  if (!isSmtpConfigured()) return { ok: false, sent: 0, message: "SMTP no configurado en el servidor (.env)." };

  const now = new Date();
  const cutoff = new Date(now.getTime() - (opts.throttleMinutes ?? 60) * 60_000);
  const claim = await prisma.user.updateMany({
    where: { id: user.id, OR: [{ lastRiskEmailAt: null }, { lastRiskEmailAt: { lt: cutoff } }] },
    data: { lastRiskEmailAt: now },
  });
  if (claim.count === 0) return { ok: true, sent: 0, message: "Ya se envió un resumen hace poco." };

  const release = () => prisma.user.update({ where: { id: user.id }, data: { lastRiskEmailAt: null } }).catch(() => {});

  const scope = await getScopeForUser(user);
  const risky = await getHighRiskStudents(scope);
  if (risky.length === 0) {
    await release();
    return { ok: true, sent: 0, message: "No hay estudiantes en riesgo." };
  }

  risky.sort((a, b) => (a.nivel === b.nivel ? a.nombre.localeCompare(b.nombre) : a.nivel === "rojo" ? -1 : 1));
  try {
    await sendMail({ to: user.email, ...(await buildEmail(risky, { saludo: user.nombre, esAdmin: scope.isAdmin })) });
  } catch (e) {
    await release(); // si falló, que se reintente en la próxima entrada
    return { ok: false, sent: 0, message: `No se pudo enviar el correo: ${(e as Error).message}` };
  }
  return { ok: true, sent: risky.length, message: `Correo enviado a ${user.email} (${risky.length} alumno(s) en riesgo).` };
}

// ============================================================================
// Correo a TODOS los coordinadores
// ============================================================================

export type CoordinatorSendResult = SendResult & { recipients: number; failed: number };

type Recipient = { id: string; nombre: string; email: string; isAdmin: boolean; carreras: string[] };

/** Cuentas habilitadas que reciben alertas, con las carreras que atiende cada una (el administrador atiende todas). */
async function getRecipients(): Promise<Recipient[]> {
  const users = await prisma.user.findMany({
    where: { habilitado: true },
    select: { id: true, nombre: true, email: true, esAdmin: true, carreras: { select: { nombre: true } } },
    orderBy: { nombre: "asc" },
  });
  return users.map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, isAdmin: isAdminUser(u), carreras: u.carreras.map((c) => c.nombre) }));
}

const enAlcance = (u: Recipient, s: RiskyStudent) => u.isAdmin || u.carreras.includes(s.carrera);

export type RecipientPreview = {
  id: string; nombre: string; email: string; isAdmin: boolean;
  /** Áreas de las carreras que atiende (vacío para el administrador: recibe todas). */
  areas: string[]; nCarreras: number; alertas: number; altos: number;
};

/** Lo que se muestra en Configuración: quién recibiría correos, de qué áreas y cuántas alertas tiene hoy. */
export async function getRecipientPreview(): Promise<RecipientPreview[]> {
  const [recipients, risky, areas] = await Promise.all([getRecipients(), getHighRiskStudents(), getAreaMap()]);
  return recipients.map((u) => {
    const mine = risky.filter((s) => enAlcance(u, s));
    const areasDe = [...new Set(u.carreras.map((c) => areas.get(c) ?? SIN_AREA))].sort((a, b) => a.localeCompare(b, "es"));
    return {
      id: u.id, nombre: u.nombre, email: u.email, isAdmin: u.isAdmin, areas: areasDe, nCarreras: u.carreras.length,
      alertas: mine.length, altos: mine.filter((s) => s.nivel === "rojo").length,
    };
  });
}

/**
 * Envía a cada coordinador habilitado un correo con las alertas NUEVAS de SUS carreras (agrupadas por área).
 * El administrador recibe las de todas. Para no repetir avisos se guarda, por persona, de qué estudiantes ya se le avisó
 * (CoordinatorAlertLog); quien sale del riesgo se olvida, así si reincide vuelve a avisar.
 *
 * Solo corre si en Configuración está activado "enviar a todos los coordinadores", salvo con `force`
 * (botón "Enviar ahora", que reenvía todas las alertas vigentes aunque ya se hayan avisado).
 */
export async function sendRiskAlertsToCoordinators(opts: { force?: boolean } = {}): Promise<CoordinatorSendResult> {
  const vacio = (ok: boolean, message: string): CoordinatorSendResult => ({ ok, sent: 0, recipients: 0, failed: 0, message });
  const settings = await getAlertSettings();
  if (!opts.force && !settings?.notifyAllCoordinators) return vacio(true, "El envío a todos los coordinadores está desactivado.");
  if (!isSmtpConfigured()) return vacio(false, "SMTP no configurado en el servidor (.env).");

  let recipients: Recipient[];
  let risky: RiskyStudent[];
  let logs: { userId: string; studentRut: string; nivel: string }[];
  try {
    [recipients, risky, logs] = await Promise.all([getRecipients(), getHighRiskStudents(), prisma.coordinatorAlertLog.findMany({ select: { userId: true, studentRut: true, nivel: true } })]);
  } catch (e) {
    console.error("[alertas] no se pudo preparar el envío a coordinadores:", e);
    return vacio(false, "No se pudo leer la base de datos. Si acabas de actualizar la página, ejecuta `npx prisma db push`.");
  }

  const logsPorUsuario = new Map<string, Map<string, string>>();
  for (const l of logs) {
    const m = logsPorUsuario.get(l.userId) ?? new Map<string, string>();
    m.set(l.studentRut, l.nivel);
    logsPorUsuario.set(l.userId, m);
  }

  type Plan = { user: Recipient; pending: RiskyStudent[] };
  const plan: Plan[] = [];
  let sinCarreras = 0;
  for (const u of recipients) {
    const mine = risky.filter((s) => enAlcance(u, s));
    const log = logsPorUsuario.get(u.id) ?? new Map<string, string>();
    if (!u.isAdmin && u.carreras.length === 0) sinCarreras++;

    // Quien ya no está en riesgo (o ya no es de las carreras de esta persona) se olvida, para volver a avisar si reincide.
    const vigentes = new Set(mine.map((s) => s.rut));
    const obsoletos = [...log.keys()].filter((rut) => !vigentes.has(rut));
    if (obsoletos.length) await prisma.coordinatorAlertLog.deleteMany({ where: { userId: u.id, studentRut: { in: obsoletos } } }).catch(() => {});

    const pending = opts.force ? mine : mine.filter((s) => { const prev = log.get(s.rut); return !prev || (prev === "amarillo" && s.nivel === "rojo"); });
    if (pending.length) plan.push({ user: u, pending });
  }

  if (plan.length === 0) {
    const extra = sinCarreras ? ` ${sinCarreras} coordinador(es) no tienen carreras asignadas.` : "";
    return { ...vacio(true, `No hay alertas nuevas que enviar a los coordinadores.${extra}`), recipients: recipients.length };
  }

  let enviados = 0, alertas = 0, fallidos = 0;
  let primerError = "";
  // De a 5 correos a la vez para no saturar el SMTP.
  for (let i = 0; i < plan.length; i += 5) {
    await Promise.all(plan.slice(i, i + 5).map(async ({ user, pending }) => {
      try {
        await sendMail({ to: user.email, ...(await buildEmail(pending, { saludo: user.nombre, esAdmin: user.isAdmin })) });
      } catch (e) {
        fallidos++;
        primerError ||= (e as Error).message;
        return;
      }
      enviados++;
      alertas += pending.length;
      await Promise.all(pending.map((s) =>
        prisma.coordinatorAlertLog.upsert({
          where: { userId_studentRut: { userId: user.id, studentRut: s.rut } },
          create: { userId: user.id, studentRut: s.rut, nivel: s.nivel },
          update: { nivel: s.nivel, sentAt: new Date() },
        })
      )).catch((e) => console.error("[alertas] no se pudo registrar el aviso:", e));
    }));
  }

  const partes = [`Correo enviado a ${enviados} coordinador${enviados === 1 ? "" : "es"} (${alertas} alerta${alertas === 1 ? "" : "s"} en total, cada uno según sus carreras).`];
  if (fallidos) partes.push(`${fallidos} no se pudo enviar: ${primerError}`);
  if (sinCarreras) partes.push(`${sinCarreras} coordinador(es) no tienen carreras asignadas.`);
  return { ok: fallidos === 0, sent: alertas, recipients: enviados, failed: fallidos, message: partes.join(" ") };
}
