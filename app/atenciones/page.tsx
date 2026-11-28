import { prisma } from "@/lib/prisma";
import { requireScope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { toAtencionDTO } from "@/lib/data";
import { Topbar } from "@/components/ui";
import AtencionFormModal from "@/components/AtencionFormModal";
import AtencionesView, { type AtencionListRow } from "@/components/AtencionesView";

export const dynamic = "force-dynamic";

export default async function AtencionesPage() {
  const scope = await requireScope();
  const [studentsRaw, atencionesRaw, coordinadores] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, orderBy: { nombre: "asc" }, select: { rut: true, nombre: true, matricula: true, carrera: true } }),
    prisma.atencion.findMany({ where: scope.atencionWhere, orderBy: { fecha: "desc" } }),
    coordinadoresDeAtencion(scope),
  ]);
  const atenciones = atencionesRaw.map(toAtencionDTO);
  const porRut = new Map(studentsRaw.map((s) => [s.rut, s]));

  const rows: AtencionListRow[] = atenciones.map((a) => {
    const s = porRut.get(a.studentRut);
    return {
      id: a.id, studentRut: a.studentRut, studentNombre: s?.nombre ?? "—", studentMatricula: s?.matricula ?? "",
      fecha: a.fecha, tipo: a.tipo, tema: a.tema, duracionMin: a.duracionMin, responsable: a.responsable, estado: a.estado,
    };
  });

  return (
    <>
      <Topbar title="Atenciones" subtitle="Historial estructurado de cada atención realizada."
        action={<AtencionFormModal students={studentsRaw} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} />} />
      <div className="content">
        <AtencionesView rows={rows} />
      </div>
    </>
  );
}
