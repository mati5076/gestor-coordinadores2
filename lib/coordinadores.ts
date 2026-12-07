import { prisma } from "@/lib/prisma";
import { isAdminUser } from "@/lib/auth";
import { rolDe } from "@/lib/roles";
import type { Scope } from "@/lib/scope";
import type { CoordinadorOpt } from "@/lib/logic";

/**
 * Cuentas habilitadas que pueden figurar como "Responsable" de una atención, con las carreras de cada una.
 * La lista desplegable de Atenciones muestra, para el estudiante elegido, solo a los coordinadores de su carrera.
 * Las cuentas administradoras (que atienden todas las carreras) solo se listan si quien mira también es administrador.
 */
export async function coordinadoresDeAtencion(scope: Scope): Promise<CoordinadorOpt[]> {
  const users = await prisma.user.findMany({
    where: { habilitado: true },
    select: { nombre: true, email: true, esAdmin: true, carreras: { select: { nombre: true } } },
    orderBy: { nombre: "asc" },
  });
  const out: CoordinadorOpt[] = [];
  for (const u of users) {
    if (isAdminUser(u)) {
      if (scope.isAdmin) out.push({ nombre: u.nombre, carreras: [], todas: true, rol: rolDe(u) });
      continue;
    }
    out.push({ nombre: u.nombre, carreras: u.carreras.map((c) => c.nombre), todas: false, rol: "coordinador" });
  }
  return out;
}
