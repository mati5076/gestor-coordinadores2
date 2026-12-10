import { prisma } from "@/lib/prisma";
import { computeRisk } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import type { Scope } from "@/lib/scope";

export type RiskyStudent = { rut: string; nombre: string; nivel: "amarillo" | "rojo"; carrera: string; matricula: string };

/**
 * Estudiantes actualmente en riesgo (medio o alto, sin abandono registrado)
 * — el mismo criterio "riesgo != verde" que ya usa el resto de la app
 * (ver KPI "Estudiantes en riesgo" en el panel general).
 * Se usa para la alerta emergente global (ver components/RiskAlertToasts.tsx).
 *
 * Si se pasa `scope`, solo se consideran los estudiantes de las carreras de ese usuario;
 * sin `scope` (p. ej. el correo del cron) se consideran todos.
 */
export async function getHighRiskStudents(scope?: Pick<Scope, "studentWhere" | "atencionWhere">): Promise<RiskyStudent[]> {
  const [studentsRaw, atencionesRaw] = await Promise.all([
    // Sin `scope` (p. ej. el correo del cron) se consideran todos, pero nunca los eliminados.
    prisma.student.findMany({ where: scope?.studentWhere ?? { deletedAt: null }, include: withMaterias }),
    prisma.atencion.findMany({ where: scope?.atencionWhere ?? { deletedAt: null, student: { deletedAt: null } } }),
  ]);

  const students = studentsRaw.map(toStudentDTO);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  const out: RiskyStudent[] = [];
  for (const s of students) {
    if (s.abandono) continue;
    const level = computeRisk(s, atenciones).level;
    if (level === "verde") continue;
    out.push({ rut: s.rut, nombre: s.nombre, nivel: level, carrera: s.carrera, matricula: s.matricula });
  }
  return out;
}
