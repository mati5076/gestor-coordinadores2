import { prisma } from "@/lib/prisma";
import { computeAlerts, RiskLevel } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { Topbar } from "@/components/ui";
import AlertList, { AlertGroup } from "@/components/AlertList";

const RISK_ORDER: Record<RiskLevel, number> = { rojo: 0, amarillo: 1, verde: 2 };

export const dynamic = "force-dynamic";

type SP = { vista?: string };

// Motivos que significan "caso pendiente": atención abierta cuyo seguimiento venció o lleva días sin movimiento (ver computeAlerts).
const esPendiente = (tipo: string) => tipo.startsWith("Seguimiento comprometido") || tipo.startsWith("Caso sin seguimiento");

export default async function AlertasPage({ searchParams }: { searchParams: SP }) {
  const scope = await requireScope();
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

  // Opción elegida en el menú lateral: todas | rojo | amarillo | pendientes
  const vista = searchParams.vista === "rojo" || searchParams.vista === "amarillo" || searchParams.vista === "pendientes" ? searchParams.vista : "";
  const visibles = vista === "pendientes" ? groups.filter((g) => g.reasons.some((r) => esPendiente(r.tipo))) : groups;

  const riesgoAlto = groups.filter((g) => g.risk === "rojo").length;
  const riesgoMedio = groups.filter((g) => g.risk === "amarillo").length;

  return (
    <>
      <Topbar
        title="Alertas"
        subtitle={
          vista === "pendientes" ? "Estudiantes con casos abiertos sin seguimiento o con el seguimiento comprometido vencido."
          : vista === "rojo" ? "Estudiantes en riesgo alto: prioridad de intervención inmediata."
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
