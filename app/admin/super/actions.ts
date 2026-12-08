"use server";
import { prisma } from "@/lib/prisma";
import { getSuperAdminSession } from "@/lib/session";
import { isSuperAdminEmail } from "@/lib/auth";
import { registrarBitacora } from "@/lib/bitacora";
import { revalidatePath } from "@/lib/revalidar";

/** `id` es la cuenta a la que se refiere el mensaje: el panel lo muestra junto a esa fila. */
export type RolState = { ok: boolean; message: string; id?: string } | undefined;

/**
 * Otorga o quita el rol de administrador a una cuenta (única forma de ser administrador: ya no hay correos fijos en el código,
 * salvo el del propio super administrador). SOLO el super administrador puede hacerlo
 * (se revalida aquí, en el servidor): un administrador común no puede darle ni quitarle el rol a nadie.
 * Los cambios valen de inmediato: el rol se lee de la base en cada petición (lib/session.ts).
 */
export async function setAdminRoleAction(userId: string, esAdmin: boolean): Promise<RolState> {
  const superAdmin = await getSuperAdminSession();
  if (!superAdmin) return { ok: false, message: "No autorizado: solo el super administrador puede cambiar quién es administrador.", id: userId };

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, message: "Usuario no encontrado.", id: userId };
  if (isSuperAdminEmail(user.email)) return { ok: false, message: "La cuenta del super administrador no se puede modificar.", id: userId };
  if (user.esAdmin === esAdmin) return { ok: true, message: `${user.nombre} ya ${esAdmin ? "era administrador" : "era coordinador"}.`, id: userId };
  if (esAdmin && !user.habilitado) return { ok: false, message: "La cuenta está deshabilitada. Habilítala primero para darle el rol de administrador.", id: userId };

  await prisma.user.update({ where: { id: userId }, data: { esAdmin } });
  await registrarBitacora({
    tipo: "cuenta", accion: esAdmin ? "otorgó rol de administrador" : "quitó rol de administrador",
    titulo: `${esAdmin ? "Rol de administrador otorgado a" : "Rol de administrador quitado a"} ${user.nombre} (${user.email})`,
    detalle: esAdmin ? "Ahora tiene acceso de administrador (excepto la gestión de administradores)." : "Volvió a ser coordinador: solo ve las carreras que tenga asignadas.",
    actor: superAdmin,
  });
  // El rol cambia lo que ve cada pantalla: se refresca todo.
  revalidatePath("/", "layout");
  return {
    ok: true,
    id: userId,
    message: esAdmin
      ? `${user.nombre} ahora es administrador. Se aplica de inmediato.`
      : `${user.nombre} dejó de ser administrador y volvió a ser coordinador (revisa sus carreras y permisos en Administración).`,
  };
}
