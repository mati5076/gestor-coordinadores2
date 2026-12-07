import { createHash, randomBytes } from "crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { isSmtpConfigured, sendMail } from "@/lib/mailer";

// Enlaces de cambio / creación de contraseña. Solo se guarda el hash (SHA-256)
// del token en la base de datos; el token en claro viaja únicamente en el
// enlace que se envía al correo del usuario.

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Genera y guarda un token nuevo para el usuario (invalida el anterior). Devuelve el token en claro. */
export async function issueResetToken(userId: string, ttlMinutes: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await prisma.user.update({
    where: { id: userId },
    data: { resetTokenHash: hashToken(token), resetTokenExp: new Date(Date.now() + ttlMinutes * 60_000) },
  });
  return token;
}

/** Busca al usuario dueño de un token vigente (o null si no existe / expiró). */
export async function findUserByResetToken(token: string | undefined | null) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return prisma.user.findFirst({
    where: { resetTokenHash: hashToken(token), resetTokenExp: { gt: new Date() }, habilitado: true },
  });
}

/** URL base de la app: APP_URL si está definida, si no se deduce de la petición. */
export function getAppUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const h = headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Igual que getAppUrl, pero sirve también fuera de una petición (el cron de correos no tiene cabeceras):
 * APP_URL → cabeceras de la petición (si las hay) → dominio de Vercel → "" (sin base: el correo no lleva enlaces).
 */
export function getAppUrlSafe(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  try {
    return getAppUrl();
  } catch {
    const v = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
    return v ? `https://${v.replace(/^https?:\/\//, "").replace(/\/+$/, "")}` : "";
  }
}

export const resetLink = (token: string, nuevo = false) =>
  `${getAppUrl()}/cambiar-password?token=${token}${nuevo ? "&nuevo=1" : ""}`;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Envía el correo con el enlace. Devuelve el error (texto) si no se pudo enviar, o null si salió bien. */
export async function sendResetEmail(opts: { to: string; nombre: string; link: string; nuevo: boolean; horas: number }): Promise<string | null> {
  if (!isSmtpConfigured()) return "SMTP no configurado en el servidor (.env).";
  const titulo = opts.nuevo ? "Crea tu contraseña" : "Cambia tu contraseña";
  const intro = opts.nuevo
    ? "El administrador creó tu cuenta de coordinador en Seguimiento — Atención estudiantil. Para entrar, crea tu contraseña con este enlace:"
    : "Recibimos una solicitud para cambiar tu contraseña de Seguimiento — Atención estudiantil. Usa este enlace:";
  const nota = `El enlace es válido por ${opts.horas} horas y solo se puede usar una vez. Si no lo solicitaste, ignora este correo.`;
  try {
    await sendMail({
      to: opts.to,
      subject: `${titulo} — Seguimiento estudiantil`,
      text: `Hola ${opts.nombre},\n\n${intro}\n${opts.link}\n\n${nota}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;color:#2b2b2b">
  <div style="background:#E30613;color:#fff;padding:14px 18px;font-weight:700;font-size:16px">${titulo}</div>
  <div style="padding:16px 18px;border:1px solid #e6e6e6;border-top:none">
    <p>Hola ${esc(opts.nombre)},</p><p>${intro}</p>
    <p style="margin:20px 0"><a href="${opts.link}" style="background:#E30613;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${titulo}</a></p>
    <p style="color:#6b6b6b;font-size:12px">${nota}</p>
  </div></div>`,
    });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Envía al coordinador su contraseña temporal (cuenta nueva o renovada). Devuelve el error (texto) o null si salió bien. */
export async function sendTempPasswordEmail(opts: { to: string; nombre: string; password: string; nueva: boolean }): Promise<string | null> {
  if (!isSmtpConfigured()) return "SMTP no configurado en el servidor (.env).";
  let base = "";
  try { base = getAppUrl(); } catch { base = getAppUrlSafe(); }
  const login = base ? `${base}/login` : "";
  const titulo = opts.nueva ? "Tu cuenta de coordinador" : "Tu nueva contraseña temporal";
  const intro = opts.nueva
    ? "El administrador creó tu cuenta de coordinador en Seguimiento — Atención estudiantil. Para entrar, usa esta contraseña temporal:"
    : "El administrador generó una nueva contraseña temporal para tu cuenta de Seguimiento — Atención estudiantil:";
  const nota = "Al iniciar sesión por primera vez te pediremos cambiarla por una contraseña propia (menú de tu usuario → Mi perfil). No la compartas con nadie. Si no esperabas este correo, avisa al administrador.";
  try {
    await sendMail({
      to: opts.to,
      subject: `${titulo} — Seguimiento estudiantil`,
      text: `Hola ${opts.nombre},\n\n${intro}\n\nCorreo: ${opts.to}\nContraseña temporal: ${opts.password}\n${login ? `\nIngresa en: ${login}\n` : ""}\n${nota}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;color:#2b2b2b">
  <div style="background:#E30613;color:#fff;padding:14px 18px;font-weight:700;font-size:16px">${titulo}</div>
  <div style="padding:16px 18px;border:1px solid #e6e6e6;border-top:none">
    <p>Hola ${esc(opts.nombre)},</p><p>${intro}</p>
    <p style="margin:6px 0 4px;color:#6b6b6b;font-size:12px">Correo</p>
    <p style="margin:0 0 12px;font-weight:600">${esc(opts.to)}</p>
    <p style="margin:6px 0 4px;color:#6b6b6b;font-size:12px">Contraseña temporal</p>
    <p style="margin:0 0 16px;font-family:Consolas,Menlo,monospace;font-size:20px;letter-spacing:1px;background:#f4f4f4;border:1px solid #e0e0e0;border-radius:6px;padding:10px 14px;display:inline-block">${esc(opts.password)}</p>
    ${login ? `<p style="margin:8px 0 20px"><a href="${login}" style="background:#E30613;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Iniciar sesión</a></p>` : ""}
    <p style="color:#6b6b6b;font-size:12px">${nota}</p>
  </div></div>`,
    });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
