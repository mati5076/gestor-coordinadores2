import { prisma } from "@/lib/prisma";
import { computeRisk } from "@/lib/logic";
import { Topbar } from "@/components/ui";
import StudentFormModal from "@/components/StudentFormModal";
import StudentCSVImport from "@/components/StudentCSVImport";
import StudentsView from "@/components/StudentsView";
import type { StudentRow, AtencionRow } from "@/components/StudentExport";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope, carrerasDisponibles } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function EstudiantesPage() {
  const scope = await requireScope();
  const [studentsRaw, atencionesRaw, carreras] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, include: withMaterias, orderBy: { nombre: "asc" } }),
    prisma.atencion.findMany({ where: scope.atencionWhere }),
    carrerasDisponibles(scope),
  ]);
  const students = studentsRaw.map(toStudentDTO);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  // Todo se calcula aquí, en el servidor; el componente cliente solo busca, filtra y exporta.
  const rows: StudentRow[] = students.map((s) => {
    const ats = atenciones.filter((a) => a.studentRut === s.rut).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return {
      rut: s.rut, nombre: s.nombre, matricula: s.matricula, carrera: s.carrera, email: s.email ?? null, telefono: s.telefono ?? null,
      riesgoManual: s.riesgoManual, abandono: s.abandono, materias: s.materias,
      riesgo: computeRisk(s, atenciones).level, nAtenciones: ats.length, ultimaAtencion: ats[0]?.fecha ?? null,
    };
  });
  const atRows: AtencionRow[] = atencionesRaw.map((a) => ({
    studentRut: a.studentRut, fecha: a.fecha.toISOString().slice(0, 10), responsable: a.responsable, tipo: a.tipo, tema: a.tema,
    duracionMin: a.duracionMin, estado: a.estado, resueltoPrimerContacto: a.resueltoPrimerContacto,
    fechaSeguimientoComprometido: a.fechaSeguimientoComprometido?.toISOString().slice(0, 10) ?? null,
    fechaCierre: a.fechaCierre?.toISOString().slice(0, 10) ?? null, observaciones: a.observaciones, acuerdos: a.acuerdos,
  }));

  const sinCarreras = !scope.isAdmin && (scope.carreras?.length ?? 0) === 0;

  return (
    <>
      <Topbar
        title="Estudiantes"
        subtitle={scope.isAdmin || !scope.carreras ? "Registro y ficha de cada estudiante en seguimiento." : `Carreras que atiendes: ${scope.carreras.join(", ") || "ninguna asignada"}.`}
        action={
          <div className="topbar-actions" data-tour="est-acciones">
            <StudentCSVImport />
            <StudentFormModal carreras={carreras} />
          </div>
        }
      />
      <div className="content">
        {sinCarreras && (
          <div className="notice notice-warn">Todavía no tienes carreras asignadas, por eso no ves estudiantes. Pídele al administrador que te asigne las carreras que atiendes.</div>
        )}
        <StudentsView students={rows} atenciones={atRows} carreras={carreras} />
      </div>
    </>
  );
}
