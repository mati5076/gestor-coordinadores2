import { prisma } from "@/lib/prisma";
import { computeAlerts, RiskLevel } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { Topbar } from "@/components/ui";
import AlertList, { AlertGroup } from "@/components/AlertList";
import AuditFeed, { type AuditSP } from "@/components/AuditFeed";

const RISK_ORDER: Record<RiskLevel, number> = { rojo: 0, amarillo: 1, verde: 2 };

export const dynamic = "force-dynamic";

type SP = AuditSP;

export default async function AlertasPage({ searchParams }: { searchParams: SP }) {
  const scope = await requireScope();

  // ADMINISTRADOR: sus alertas son una bitácora de auditoría con lo que modifican los coordinadores.
  // (La opción «Alertas de riesgo» del menú lateral sigue mostrando las alertas de riesgo de todos los estudiantes.)
  if (scope.isAdmin && searchParams.vista !== "riesgo") {
    const v = searchParams.vista;
    return (
      <>
        <Topbar
          title="Alertas"
          subtitle={
            v === "atenciones" ? "Auditoría: atenciones que los coordinadores crearon, modificaron, cerraron, eliminaron o restauraron."
            : v === "estudiantes" ? "Auditoría: estudiantes que los coordinadores crearon, modificaron, eliminaron o restauraron."
            : v === "importaciones" ? "Auditoría: archivos CSV importados por los coordinadores."
            : "Bitácora de auditoría: todas las modificaciones realizadas por los coordinadores."
          }
        />
        <div className="content content-wide">
          <AuditFeed searchParams={searchParams} />
        </div>
      </>
    );
  }

  const [studentsRaw, atencionesRaw, coordinadores] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, include: withMaterias }),
    prisma.atencion.findMany({ where: scope.atencionWhere }),
    coordinadoresDeAtencion(scope),
  ]);
  const students = studentsRaw.map(toStudentDTO);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  // computeAlerts() sigue devolviendo una alerta por motivo (para el resumen
  // del dashboard). Acá las agrupamos por estudiante: un caso crítico con
  // 5 motivos debe verse como 1 tarjeta priorizada, no como 5 filas sueltas.
  const rawAlerts = computeAlerts(students, atenciones);
  const groupedMap = new Map<string, AlertGroup>();
  for (const a of rawAlerts) {
    const s = students.find((st) => st.rut === a.studentRut);
    if (!s) continue;
    if (!groupedMap.has(a.studentRut)) {
      groupedMap.set(a.studentRut, { studentRut: s.rut, nombre: s.nombre, carrera: s.carrera, matricula: s.matricula, risk: a.risk, reasons: [] });
    }
    groupedMap.get(a.studentRut)!.reasons.push({ ic: a.ic, tipo: a.tipo, detalle: a.detalle });
  }
  const groups = Array.from(groupedMap.values()).sort((a, b) => {
    const byRisk = RISK_ORDER[a.risk] - RISK_ORDER[b.risk];
    return byRisk !== 0 ? byRisk : b.reasons.length - a.reasons.length; // más motivos = más urgente
  });

  // Opción elegida en el menú lateral: todas | rojo | amarillo (el administrador también llega aquí con «riesgo»)
  const vista = searchParams.vista === "rojo" || searchParams.vista === "amarillo" ? searchParams.vista : "";
  const visibles = groups;

  const riesgoAlto = groups.filter((g) => g.risk === "rojo").length;
  const riesgoMedio = groups.filter((g) => g.risk === "amarillo").length;

  return (
    <>
      <Topbar
        title="Alertas"
        subtitle={
          vista === "rojo" ? "Estudiantes en riesgo alto: prioridad de intervención inmediata."
          : vista === "amarillo" ? "Estudiantes en riesgo medio: a seguir de cerca."
          : "Estudiantes priorizados que requieren revisión o intervención."
        }
      />
      <div className="content">
        <div className="grid kpi-grid" style={{ gridTemplateColumns: "repeat(3,1fr)", marginBottom: 18 }} data-tour="alertas-kpis">
          <div className="card kpi-card kpi-accent total">
            <span className="kpi-label">🚨 Estudiantes con alerta</span>
            <span className="kpi-value">{groups.length}</span>
            <span className="kpi-sub">requieren revisión</span>
          </div>
          <div className="card kpi-card kpi-accent alto">
            <span className="kpi-label">🔴 Riesgo alto</span>
            <span className="kpi-value">{riesgoAlto}</span>
            <span className="kpi-sub">prioridad de intervención inmediata</span>
          </div>
          <div className="card kpi-card kpi-accent medio">
            <span className="kpi-label">🟡 Riesgo medio</span>
            <span className="kpi-value">{riesgoMedio}</span>
            <span className="kpi-sub">a seguir de cerca</span>
          </div>
        </div>

        <AlertList key={vista} groups={visibles} initialFilter={vista === "rojo" || vista === "amarillo" ? vista : "todas"} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} />
      </div>
    </>
  );
}
