import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ADMIN_EMAILS, SUPER_ADMIN_EMAILS } from "@/lib/auth";
import type { AuditAlert } from "@/components/AuditAlertToasts";

// ============================================================================
// Alertas del administrador = bitácora de auditoría de lo que modifican los coordinadores.
// Se alimenta de la tabla Bitacora (lib/bitacora.ts): cada atención creada, editada, cerrada, eliminada o restaurada,
// cada estudiante creado, modificado, eliminado o restaurado y cada importación deja una fila con quién, cuándo y qué.
// Aquí solo se filtran las filas cuyo autor NO es la cuenta administradora.
// ============================================================================

/**
 * Filtro: solo lo hecho por coordinadores (excluye a las cuentas administradoras: las fijas, el super administrador
 * y las que recibieron el rol de administrador desde la página).
 */
export async function soloCoordinadores(): Promise<Prisma.BitacoraWhereInput> {
  const admins = await prisma.user.findMany({ where: { esAdmin: true }, select: { email: true } });
  return { NOT: { actorEmail: { in: [...ADMIN_EMAILS, ...SUPER_ADMIN_EMAILS, ...admins.map((a) => a.email)], mode: "insensitive" } } };
}

/** Vista lateral de Alertas (administrador) → tipos de la bitácora que muestra. "" = todos. */
export const AUDIT_VISTAS: Record<string, string[]> = {
  "": [],
  atenciones: ["atencion"],
  estudiantes: ["estudiante"],
  importaciones: ["importacion"],
};

/** Últimas modificaciones de coordinadores, para los avisos emergentes del administrador. Nunca lanza. */
export async function getUltimasModificacionesDeCoordinadores(n = 20): Promise<AuditAlert[]> {
  try {
    const rows = await prisma.bitacora.findMany({ where: await soloCoordinadores(), orderBy: { createdAt: "desc" }, take: n });
    return rows.map((r) => ({ id: r.id, tipo: r.tipo, accion: r.accion, titulo: r.titulo, actorNombre: r.actorNombre, createdAt: r.createdAt.toISOString() }));
  } catch (e) {
    console.error("No se pudo leer la bitácora para los avisos del administrador", e);
    return [];
  }
}
