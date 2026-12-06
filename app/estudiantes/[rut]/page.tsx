import { prisma } from "@/lib/prisma";
import { computeRisk, fmtPct, modalidadLabel, asistenciaMinimaDe, asistenciaEstado } from "@/lib/logic";
import { RiskChip, EstadoBadge, initials, fmtDate, Topbar } from "@/components/ui";
import StudentFormModal from "@/components/StudentFormModal";
import AtencionFormModal from "@/components/AtencionFormModal";
import DeleteStudentButton from "@/components/DeleteStudentButton";
import { notFound } from "next/navigation";
import Link from "next/link";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope, carrerasDisponibles } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { formatRut, normalizeRut } from "@/lib/rut";
import { fmtSegundos } from "@/lib/duration";

export const dynamic = "force-dynamic";

export default async function StudentDetailPage({ params }: { params: { rut: string } }) {
  const scope = await requireScope();
  // El RUT viaja en la dirección (/estudiantes/12345678-5); se normaliza por si llega con puntos o en minúscula.
  let rutParam = params.rut;
  try { rutParam = decodeURIComponent(rutParam); } catch { /* dirección mal formada: se busca tal cual y dará 404 */ }
  const rut = normalizeRut(rutParam) ?? rutParam;
  // Si el estudiante es de una carrera que este coordinador no atiende, se trata como inexistente.
  const studentRaw = await prisma.student.findFirst({ where: { rut, ...scope.studentWhere }, include: withMaterias });
  if (!studentRaw) notFound();
  const [atencionesRaw, carreras, coordinadores] = await Promise.all([
    prisma.atencion.findMany({ where: { studentRut: studentRaw.rut, deletedAt: null }, orderBy: { fecha: "desc" } }),
    carrerasDisponibles(scope),
    coordinadoresDeAtencion(scope),
  ]);

  const student = toStudentDTO(studentRaw);
  const historial = atencionesRaw.map(toAtencionDTO);
  const risk = computeRisk(student, historial);
  const studentOpt = { rut: student.rut, nombre: student.nombre, matricula: student.matricula, carrera: student.carrera, email: student.email ?? null };

  const datos: [string, string][] = [
    ["RUT", formatRut(student.rut)], ["Matrícula", student.matricula], ["Carrera", student.carrera],
    ["Email", student.email || "—"], ["Teléfono", student.telefono || "—"],
    ["Materias", String(student.materias.length)], ["Abandono", student.abandono ? "Sí" : "No"],
  ];

  return (
    <>
      <Topbar
        title="Ficha del estudiante"
        subtitle={`RUT ${formatRut(student.rut)} · ${student.matricula} · ${student.carrera}`}
        action={<Link href="/estudiantes" className="btn">← Volver a estudiantes</Link>}
      />
      <div className="content" style={{ maxWidth: 780 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start", marginBottom: 16 }}>
          <div className="avatar" style={{ width: 46, height: 46, fontSize: 15 }}>{initials(student.nombre)}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: "Lexend", fontWeight: 600, fontSize: 16 }}>{student.nombre}</div>
            <div style={{ marginTop: 8 }}><RiskChip level={risk.level} /></div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <StudentFormModal existing={student} carreras={carreras} canDelete={scope.permisos.eliminar} trigger={<button className="btn btn-primary">Editar datos</button>} />
            {scope.permisos.eliminar && <DeleteStudentButton rut={student.rut} nombre={student.nombre} redirectTo="/estudiantes" label="Eliminar estudiante" className="btn btn-danger" />}
          </div>
        </div>

        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 14 }}>
            {datos.map(([k, v]) => (
              <div key={k}>
                <div className="muted" style={{ fontSize: 11.5 }}>{k}</div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card" style={{ marginBottom: 16, overflowX: "auto" }}>
          <div style={{ padding: "14px 18px 6px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 className="section-title" style={{ margin: 0 }}>Materias ({student.materias.length})</h3>
            <StudentFormModal existing={student} carreras={carreras} canDelete={scope.permisos.eliminar} trigger={<button className="btn btn-sm">Agregar / editar materias</button>} />
          </div>
          {student.materias.length === 0 ? (
            <div className="empty-state">Este estudiante no tiene materias registradas.</div>
          ) : (
            <table>
              <thead><tr><th>Materia</th><th>Tipo</th><th>Asistencia</th><th>Rendimiento</th><th>Eval. no rendidas</th></tr></thead>
              <tbody>
                {student.materias.map((m) => {
                  const est = asistenciaEstado(m);
                  return (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600 }}>{m.nombre}</td>
                      <td className="muted">{modalidadLabel(m.modalidad)}</td>
                      {est === "na" ? (
                        <td className="muted">{m.modalidad === "online" ? "No aplica" : <>{fmtPct(m.asistencia)} <span style={{ fontSize: 11.5 }}>/ sin mínimo definido</span></>}</td>
                      ) : (
                        <td style={{ fontWeight: 600, color: est === "critica" ? "var(--rojo)" : est === "baja" ? "var(--amarillo)" : undefined }}>
                          {fmtPct(m.asistencia)} <span className="muted" style={{ fontWeight: 400, fontSize: 11.5 }}>/ mín. {asistenciaMinimaDe(m)}%</span>
                        </td>
                      )}
                      <td style={{ textTransform: "capitalize" }}>{m.rendimiento}</td>
                      <td>{m.evaluacionesPerdidas}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="card card-pad" style={{ marginBottom: 16, background: "var(--soft)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>FACTORES DE RIESGO</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {risk.reasons.map((r, i) => <li key={i} style={{ marginBottom: 3 }}>{r}</li>)}
          </ul>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3 className="section-title" style={{ margin: 0 }}>Historial de atenciones</h3>
          <AtencionFormModal students={[studentOpt]} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} presetStudentRut={student.rut} trigger={<button className="btn btn-primary">+ Nueva atención</button>} />
        </div>

        {historial.length === 0 ? (
          <div className="empty-state">Sin atenciones registradas todavía.</div>
        ) : (
          <div className="timeline">
            {historial.map((a, i) => (
              <div className="tl-item" key={a.id}>
                <div className="tl-dot-wrap">
                  <div className="tl-dot" />
                  {i < historial.length - 1 && <div className="tl-line" />}
                </div>
                <div className="tl-card">
                  <div className="tl-head">
                    <b>{a.tema}</b>
                    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                      <EstadoBadge estado={a.estado} />
                      <AtencionFormModal students={[studentOpt]} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} existing={a} canDelete={scope.permisos.eliminar} trigger={<button className="btn btn-sm">Editar</button>} />
                    </span>
                  </div>
                  <div className="tl-meta">{fmtDate(a.fecha)} · {a.tipo} · {a.duracionSeg != null ? fmtSegundos(a.duracionSeg) : `${a.duracionMin} min`} · {a.responsable}</div>
                  {a.estado === "cerrado" && a.tiempoCierreSeg != null && <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>⏱ Tiempo hasta el cierre: <b>{fmtSegundos(a.tiempoCierreSeg)}</b></div>}
                  {a.observaciones && <div style={{ fontSize: 12.5, marginTop: 5 }}>{a.observaciones}</div>}
                  {a.acuerdos && <div style={{ fontSize: 12.5, marginTop: 5 }}><b>Acuerdo:</b> {a.acuerdos}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
