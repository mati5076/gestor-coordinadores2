// ============================================================================
// Rol visible de cada cuenta y cómo se muestra su nombre en la página: «Kevin Ibarra (coordinador)», «Admin (administrador)».
// Archivo puro (sin imports de servidor): se usa también desde componentes cliente.
// ============================================================================
import { isAdminUser, isSuperAdminEmail } from "@/lib/auth";

export type Rol = "super" | "admin" | "coordinador";

export const ROL_NOMBRE: Record<Rol, string> = {
  super: "super administrador",
  admin: "administrador",
  coordinador: "coordinador",
};

/** Rol de una cuenta: el super administrador, un administrador (fijo u otorgado) o un coordinador. */
export function rolDe(u: { email: string | null | undefined; esAdmin?: boolean | null }): Rol {
  if (isSuperAdminEmail(u.email)) return "super";
  return isAdminUser(u) ? "admin" : "coordinador";
}

/** «Kevin Ibarra (coordinador)». */
export const nombreConRol = (nombre: string, rol: Rol) => `${nombre} (${ROL_NOMBRE[rol]})`;

/** Atajo: nombre con su rol a partir de la cuenta. */
export const etiquetaCuenta = (u: { nombre: string; email: string | null | undefined; esAdmin?: boolean | null }) => nombreConRol(u.nombre, rolDe(u));
