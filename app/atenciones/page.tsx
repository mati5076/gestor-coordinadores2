import { prisma } from "@/lib/prisma";
import { requireScope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { toAtencionDTO } from "@/lib/data";
import { EstadoBadge, fmtDate, Topbar } from "@/components/ui";
import AtencionFormModal from "@/components/AtencionFormModal";

export const dynamic = "force-dynamic";

export default async function AtencionesPage() {
  const scope = await requireScope();
  const [studentsRaw, atencionesRaw, coordinadores] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, orderBy: { nombre: "asc" }, select: { id: true, nombre: true, matricula: true, carrera: true } }),
    prisma.atencion.findMany({ where: scope.atencionWhere, orderBy: { fecha: "desc" } }),
    coordinadoresDeAtencion(scope),
  ]);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  return (
    <>
      <Topbar title="Atenciones" subtitle="Historial estructurado de cada atención realizada."
        action={<AtencionFormModal students={studentsRaw} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} />} />
      <div className="content">
        <div className="card">
          {atenciones.length === 0 ? (
            <div className="empty-state">Aún no hay atenciones registradas.</div>
          ) : (
            <table>
              <thead><tr><th>Fecha</th><th>Estudiante</th><th>Tipo</th><th>Tema</th><th>Duración</th><th>Responsable</th><th>Estado</th></tr></thead>
              <tbody>
                {atenciones.map((a) => {
                  const s = studentsRaw.find((st) => st.id === a.studentId);
                  return (
                    <tr key={a.id}>
                      <td className="muted">{fmtDate(a.fecha)}</td>
                      <td style={{ fontWeight: 600 }}>{s?.nombre ?? "—"}</td>
                      <td>{a.tipo}</td>
                      <td>{a.tema}</td>
                      <td className="muted">{a.duracionMin} min</td>
                      <td className="muted">{a.responsable}</td>
                      <td><EstadoBadge estado={a.estado} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
