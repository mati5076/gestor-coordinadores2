import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, SessionPayload, verifySessionToken, isAdminUser, isSuperAdminEmail } from "@/lib/auth";

/** Sesión validada contra la base: además de los datos de la cookie, trae el rol vigente (se actualiza al instante si el super admin lo cambia). */
export type ActiveSession = SessionPayload & { isAdmin: boolean; isSuperAdmin: boolean };

/** Lee y valida la sesión actual desde la cookie. Úsalo en Server Components y Server Actions. */
// `cache`: el layout y la página piden la sesión en la misma petición; así la consulta a la base se hace una sola vez.
export const getSession = cache(async (): Promise<ActiveSession | null> => {
  const payload = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  // El middleware (runtime Edge) no puede consultar la base de datos, así que aquí se revalida
  // que la cuenta siga existiendo y habilitada: si el administrador la deshabilita, la sesión deja de valer.
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { habilitado: true, esAdmin: true } });
  if (!user || !user.habilitado) return null;
  // El rol se lee de la base en cada petición (no de la cookie): si el super admin quita el rol, deja de valer de inmediato.
  return { ...payload, isAdmin: isAdminUser({ email: payload.email, esAdmin: user.esAdmin }), isSuperAdmin: isSuperAdminEmail(payload.email) };
});

/** true si la cookie de sesión es válida (firma y vigencia) pero la cuenta ya no está habilitada / no existe. */
export async function hasRevokedSession(): Promise<boolean> {
  const payload = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  return !!payload && !(await getSession());
}

/** Sesión válida de una cuenta administradora (super administrador o con el rol otorgado desde la página), o `null`. Úsalo en las acciones de /admin. */
export async function getAdminSession(): Promise<ActiveSession | null> {
  const session = await getSession();
  return session?.isAdmin ? session : null;
}

/** Sesión válida del super administrador, o `null`. Solo él puede otorgar o quitar el rol de administrador. */
export async function getSuperAdminSession(): Promise<ActiveSession | null> {
  const session = await getSession();
  return session?.isSuperAdmin ? session : null;
}
