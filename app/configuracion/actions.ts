"use server";
import { prisma } from "@/lib/prisma";
import { getSession, getAdminSession } from "@/lib/session";
import { revalidatePath } from "@/lib/revalidar";
import { sendRiskAlertEmail, sendRiskSummaryToUser, sendRiskAlertsToCoordinators, getAlertSettings } from "@/lib/alert-email";
import { isSmtpConfigured, sendMail } from "@/lib/mailer";

export type ActionState = { ok: boolean; message: string } | undefined;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function requireSession() {
  if (!(await getSession())) throw new Error("No autorizado");
}
/** Configuración es solo del administrador (los coordinadores ya no la ven). */
async function requireAdminConfig() {
  if (!(await getAdminSession())) throw new Error("Solo el administrador puede cambiar la configuración.");
}

export async function saveAlertSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdminConfig();
  const emailEnabled = formData.get("emailEnabled") === "on";
  const coordinatorEmail = String(formData.get("coordinatorEmail") || "").trim();
  if (emailEnabled && !EMAIL_RE.test(coordinatorEmail)) {
    return { ok: false, message: "Ingresa un correo válido para el coordinador." };
  }
  await prisma.alertSettings.upsert({
    where: { id: "global" },
    create: { id: "global", emailEnabled, coordinatorEmail: coordinatorEmail || null },
    update: { emailEnabled, coordinatorEmail: coordinatorEmail || null },
  });
  revalidatePath("/configuracion");
  return { ok: true, message: "Configuración guardada." };
}

export async function sendTestEmail(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdminConfig();
  const to = String(formData.get("coordinatorEmail") || "").trim();
  if (!EMAIL_RE.test(to)) return { ok: false, message: "Ingresa un correo válido antes de probar." };
  if (!isSmtpConfigured()) return { ok: false, message: "SMTP no configurado en el servidor (.env)." };
  try {
    await sendMail({
      to,
      subject: "Prueba — Alertas de Seguimiento estudiantil",
      text: "Este es un correo de prueba. Las alertas de riesgo llegarán a esta dirección.",
      html: "<p>Este es un correo de prueba. Las alertas de riesgo llegarán a esta dirección.</p>",
    });
    return { ok: true, message: `Correo de prueba enviado a ${to}.` };
  } catch (e) {
    return { ok: false, message: `No se pudo enviar: ${(e as Error).message}` };
  }
}

async function requireAdmin() {
  if (!(await getAdminSession())) throw new Error("Solo el administrador puede cambiar esto.");
}

/** Activa o desactiva el envío automático de alertas a todos los coordinadores (solo administrador). */
export async function saveCoordinatorBroadcast(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const notifyAllCoordinators = formData.get("notifyAllCoordinators") === "on";
  try {
    await prisma.alertSettings.upsert({
      where: { id: "global" },
      create: { id: "global", notifyAllCoordinators },
      update: { notifyAllCoordinators },
    });
  } catch (e) {
    console.error("[alertas] no se pudo guardar notifyAllCoordinators:", e);
    return { ok: false, message: "No se pudo guardar. Ejecuta `npx prisma db push` para crear la nueva columna y vuelve a intentarlo." };
  }
  revalidatePath("/configuracion");
  return {
    ok: true,
    message: notifyAllCoordinators
      ? "Listo: cada coordinador recibirá por correo las alertas de sus carreras, y el administrador recibirá todas."
      : "Envío a todos los coordinadores desactivado.",
  };
}

/** Envía ahora mismo a cada coordinador las alertas vigentes de sus carreras (solo administrador). */
export async function sendAlertsToAllCoordinators(): Promise<ActionState> {
  await requireAdmin();
  const r = await sendRiskAlertsToCoordinators({ force: true });
  return { ok: r.ok, message: r.message };
}

/** Envía todas las alertas vigentes ahora mismo, aunque ya se hayan avisado antes. */
export async function resendAllAlerts(): Promise<ActionState> {
  await requireAdminConfig();
  const r = await sendRiskAlertEmail({ force: true });
  return { ok: r.ok, message: r.message };
}

/**
 * Se llama automáticamente al abrir la app (ver RiskAlertToasts):
 *  1. Envía a quien acaba de entrar el resumen de TODOS los estudiantes en riesgo (de sus carreras).
 *  2. Si en Configuración hay un correo de coordinador distinto, le avisa de las alertas nuevas.
 *  3. Si en Configuración está activo "enviar a todos los coordinadores", en vez de 1 avisa a cada uno de lo nuevo en sus carreras.
 * Los errores de correo nunca deben romper la navegación, por eso se capturan.
 */
export async function notifyCoordinatorOfNewAlerts(): Promise<void> {
  const session = await getSession();
  if (!session) return;

  const settings = await getAlertSettings();

  // Con "enviar a todos los coordinadores" activo, cada coordinador recibe las alertas nuevas de sus carreras
  // (esto reemplaza al resumen individual de quien entra, para no mandar dos correos con lo mismo).
  if (settings?.notifyAllCoordinators) {
    try {
      await sendRiskAlertsToCoordinators();
    } catch (e) {
      console.error("[alertas] no se pudo avisar a los coordinadores:", e);
    }
    try {
      await sendRiskAlertEmail(); // el correo único de Configuración (se omite si ya es de un coordinador)
    } catch (e) {
      console.error("[alertas] no se pudo avisar al correo del coordinador:", e);
    }
    return;
  }

  const coordinatorEmail = settings?.emailEnabled ? settings.coordinatorEmail?.toLowerCase() : null;
  const esElMismo = coordinatorEmail === session.email.toLowerCase();

  try {
    await sendRiskSummaryToUser({ id: session.sub, email: session.email, nombre: session.nombre });
  } catch (e) {
    console.error("[alertas] no se pudo enviar el resumen al usuario:", e);
  }
  if (!esElMismo) {
    try {
      await sendRiskAlertEmail();
    } catch (e) {
      console.error("[alertas] no se pudo avisar al correo del coordinador:", e);
    }
  }
}
