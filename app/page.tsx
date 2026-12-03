import { prisma } from "@/lib/prisma";
import { computeKPIs, computeAlerts } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope } from "@/lib/scope";
import { Topbar } from "@/components/ui";
import { TipoDuracionChart, EstadoCasosChart, AlertasChart, TopEstudiantesChart, type AlertaTipoRow } from "@/components/DashboardCharts";
import Link from "next/link";
import TourLauncher from "@/components/TourLauncher";

// Server Component: los datos se leen directamente de la base de datos en el
// servidor con Prisma, sin necesidad de exponer una API REST intermedia.
export default async function DashboardPage({ searchParams }: { searchParams: { vista?: string } }) {
  // Opciones del menú lateral: "" (resumen completo) | indicadores | estadisticas
  const vista = searchParams.vista === "indicadores" || searchParams.vista === "estadisticas" ? searchParams.vista : "";
  const verIndicadores = vista !== "estadisticas";
  const verEstadisticas = vista !== "indicadores";
  const scope = await requireScope();
  const [studentsRaw, atencionesRaw] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, include: withMaterias }),
    prisma.atencion.findMany({ where: scope.atencionWhere }),
  ]);

  // Normalizamos fechas a "YYYY-MM-DD" para que coincidan con lib/logic.ts
  const students = studentsRaw.map(toStudentDTO);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  const k = computeKPIs(students, atenciones);
  const alerts = computeAlerts(students, atenciones);

  // Alertas agrupadas por tipo y nivel de riesgo para el gráfico (los "hace N días" se juntan en un solo tipo).
  const porTipo = new Map<string, AlertaTipoRow>();
  for (const a of alerts) {
    const tipo = a.tipo.replace(/^Caso sin seguimiento hace \d+ días$/, "Caso sin seguimiento");
    const fila = porTipo.get(tipo) ?? { tipo, alto: 0, medio: 0 };
    if (a.risk === "rojo") fila.alto++; else fila.medio++;
    porTipo.set(tipo, fila);
  }
  const alertasPorTipo = [...porTipo.values()].sort((x, y) => y.alto + y.medio - (x.alto + x.medio));

  return (
    <>
      <Topbar title="Panel general" subtitle={vista === "indicadores" ? "Indicadores clave de riesgo y gestión." : vista === "estadisticas" ? "Gráficos, alertas prioritarias y estudiantes con más atenciones." : "Resumen de indicadores clave y estado general del proceso."} action={<TourLauncher />} />
      <div className="content">
        {verIndicadores && (<>
        <div className="grid kpi-grid kpi-grid-3" style={{ marginBottom: 18 }} data-tour="dash-riesgo">
          <Kpi label="👥 Estudiantes en riesgo" value={k.riskDist.rojo + k.riskDist.amarillo} sub={`${k.riskDist.rojo} en riesgo alto · ${k.riskDist.amarillo} en riesgo medio`} />
          <Kpi label="📂 Casos cerrados" value={`${k.pctCerrados}%`} sub={`${k.nCerrados} de ${k.totalAtenciones} atenciones`} />
          <Kpi label="✅ Resolución 1er contacto" value={`${k.tasaPrimerContacto}%`} sub="de las atenciones registradas" />
        </div>
        <div className="grid kpi-grid kpi-grid-3" style={{ marginBottom: 22 }} data-tour="dash-gestion">
          <Kpi label="📈 Atenciones por estudiante" value={k.promAtencionesPorEstudiante.toFixed(1)} sub={`promedio · ${k.totalAtenciones} atenciones totales`} />
          <Kpi label="⏱ Tiempo promedio de atención" value={`${k.tiempoPromedioGeneral} min`} sub="promedio general por atención" />
          <Kpi label="🔄 Reincidencia de consultas" value={`${k.tasaReincidencia}%`} sub="estudiantes con mismo tema recurrente" />
        </div>
        </>)}

        {verEstadisticas && (<>
        <div className="grid two-col" style={{ marginBottom: 18 }} data-tour="dash-graficos">
          <div className="card card-pad">
            <h3 className="section-title">Tiempo promedio por tipo de requerimiento</h3>
            <p className="section-sub">Minutos promedio por atención, según tipo</p>
            <TipoDuracionChart data={k.tiempoPromedioPorTipo} promedioGeneral={k.tiempoPromedioGeneral} />
          </div>
          <div className="card card-pad">
            <h3 className="section-title">Estado de los casos</h3>
            <p className="section-sub">Distribución abiertos / en seguimiento / cerrados</p>
            <EstadoCasosChart abiertos={k.nAbiertos} seguimiento={k.nSeguimiento} cerrados={k.nCerrados} />
          </div>
        </div>

        <div className="grid two-col">
          <div className="card card-pad" data-tour="dash-alertas">
            <h3 className="section-title">⚑ Alertas prioritarias</h3>
            <p className="section-sub">Alertas vigentes por tipo y nivel de riesgo · {alerts.length} en total</p>
            <AlertasChart data={alertasPorTipo} />
            {alerts.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <Link href="/alertas" className="btn">Ver las {alerts.length} alertas →</Link>
              </div>
            )}
          </div>
          <div className="card card-pad" data-tour="dash-top">
            <h3 className="section-title">👤 Estudiantes con más atenciones</h3>
            <p className="section-sub">Cantidad de atenciones registradas por estudiante</p>
            <TopEstudiantesChart data={k.topEstudiantes.map((t) => ({ nombre: t.nombre, count: t.count }))} />
          </div>
        </div>
        </>)}
      </div>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="card kpi-card">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
}
