"use server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { createSessionToken, MIN_PASSWORD_LENGTH, SESSION_COOKIE, SESSION_COOKIE_MAX_AGE } from "@/lib/auth";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";

export type PerfilState = { ok?: boolean; error?: string; info?: string } | undefined;

/**
 * Cambia el nombre de quien tiene la sesión abierta (el correo no se puede modificar).
 * Las atenciones guardan el nombre del responsable como texto, así que también se actualizan
 * para que el coordinador siga viendo como suyas las atenciones que ya había atendido.
 */
export async function updateNombreAction(_prev: PerfilState, formData: FormData): Promise<PerfilState> {
  const session = await getSession();
  if (!session) return { error: "Tu sesión expiró. Vuelve a iniciar sesión." };

  const nombre = String(formData.get("nombre") || "").replace(/\s+/g, " ").trim();
  if (nombre.length < 2) return { error: "El nombre debe tener al menos 2 caracteres." };
  if (nombre.length > 80) return { error: "El nombre no puede pasar de 80 caracteres." };

  const user = await prisma.user.findUnique({ where: { id: session.sub }, select: { id: true, email: true, nombre: true } });
  if (!user) return { error: "No se encontró tu cuenta." };
  if (nombre === user.nombre) return { info: "Ese ya es tu nombre; no hay cambios que guardar." };

  const repetido = await prisma.user.findFirst({ where: { nombre: { equals: nombre, mode: "insensitive" }, NOT: { id: user.id } }, select: { id: true } });
  if (repetido) return { error: "Ya existe otra cuenta con ese nombre. Agrega tu segundo apellido u otro dato para distinguirlos." };

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { nombre } }),
    prisma.atencion.updateMany({ where: { responsable: { equals: user.nombre, mode: "insensitive" } }, data: { responsable: nombre } }),
  ]);

  // La sesión guarda el nombre: se vuelve a emitir para que el cambio se vea de inmediato.
  cookies().set({
    name: SESSION_COOKIE, value: await createSessionToken({ id: user.id, email: user.email, nombre }),
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_COOKIE_MAX_AGE,
  });
  revalidatePath("/", "layout");
  return { ok: true, info: "Nombre actualizado." };
}

/** Cambia la contraseña: pide la actual y la nueva dos veces (confirmación). */
export async function changePasswordAction(_prev: PerfilState, formData: FormData): Promise<PerfilState> {
  const session = await getSession();
  if (!session) return { error: "Tu sesión expiró. Vuelve a iniciar sesión." };

  const actual = String(formData.get("actual") || "");
  const nueva = String(formData.get("password") || "");
  const nueva2 = String(formData.get("password2") || "");

  if (!actual) return { error: "Escribe tu contraseña actual." };
  if (nueva.length < MIN_PASSWORD_LENGTH) return { error: `La contraseña nueva debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` };
  if (nueva !== nueva2) return { error: "Las contraseñas nuevas no coinciden. Escríbelas de nuevo." };
  if (nueva === actual) return { error: "La contraseña nueva debe ser distinta de la actual." };

  const user = await prisma.user.findUnique({ where: { id: session.sub }, select: { id: true, password: true } });
  if (!user) return { error: "No se encontró tu cuenta." };
  if (!(await bcrypt.compare(actual, user.password))) return { error: "La contraseña actual no es correcta." };

  await prisma.user.update({
    where: { id: user.id },
    data: { password: await bcrypt.hash(nueva, 10), failedAttempts: 0, resetTokenHash: null, resetTokenExp: null, tempPassword: null, tempPasswordAt: null },
  });
  return { ok: true, info: "Contraseña actualizada." };
}
