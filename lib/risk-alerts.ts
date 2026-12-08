import { prisma } from "@/lib/prisma";
import { computeRisk } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import type { Scope } from "@/lib/scope";
import { datosDelAlcance } from "@/lib/alcance-datos";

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
  // Con `scope` se reutiliza la lectura compartida (lib/alcance-datos.ts); sin `scope` (cron) se leen todos, nunca los eliminados.
  let students, atenciones;
  if (scope) {
    ({ students, todas: atenciones } = await datosDelAlcance(scope));
  } else {
    const [studentsRaw, atencionesRaw] = await Promise.all([
      prisma.student.findMany({ where: { deletedAt: null }, include: withMaterias }),
      prisma.atencion.findMany({ where: { deletedAt: null, student: { deletedAt: null } } }),
    ]);
    students = studentsRaw.map(toStudentDTO);
    atenciones = atencionesRaw.map(toAtencionDTO);
  }

  const out: RiskyStudent[] = [];
  for (const s of students) {
    if (s.abandono) continue;
    const level = computeRisk(s, atenciones).level;
    if (level === "verde") continue;
    out.push({ rut: s.rut, nombre: s.nombre, nivel: level, carrera: s.carrera, matricula: s.matricula });
  }
  return out;
}
