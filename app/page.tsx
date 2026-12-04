import { prisma } from "@/lib/prisma";
import { computeKPIs, computeAlerts } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope, getScopeForUser } from "@/lib/scope";
import { isAdminEmail } from "@/lib/auth";
import { PANEL_BLOQUES, type PanelClave } from "@/lib/permisos";
import { buildHref } from "@/lib/nav";
import { Topbar } from "@/components/ui";
import { TipoDuracionChart, EstadoCasosChart, AlertasChart, TopEstudiantesChart, type AlertaTipoRow } from "@/components/DashboardCharts";
import HrefSelect from "@/components/HrefSelect";
import Link from "next/link";
import TourLauncher from "@/components/TourLauncher";

export const dynamic = "force-dynamic";

const mismo = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

// Server Component: los datos se leen directamente de la base de datos en el
// servidor con Prisma, sin necesidad de exponer una API REST intermedia.
//
// PANEL INDIVIDUAL: cada coordinador ve SU panel general:
//   · estudiantes y riesgo → los de las carreras que atiende,
//   · atenciones y sus métricas (cerrados, 1er contacto, tiempos, reincidencia, gráficos) → las atenciones donde ÉL es el responsable,
//   · y solo los bloques que el administrador no le haya ocultado (Administración → Permisos de coordinadores).
// El ADMINISTRADOR ve por defecto el panel global y, con el filtro «Coordinador», el panel de un coordinador en específico,
// tal como lo ve ese coordinador.
export default async function DashboardPage({ searchParams }: { searchParams: { vista?: string; coordinador?: string } }) {
  // Opciones del menú lateral: "" (resumen completo) | indicadores | estadisticas
  const vista = searchParams.vista === "indicadores" || searchParams.vista === "estadisticas" ? searchParams.vista : "";
  const verIndicadores = vista !== "estadisticas";
  const verEstadisticas = vista !== "indicadores";
  const scope = await requireScope();

  // Filtro del administrador: ver el panel de un coordinador en específico.
  let coordinadores: { id: string; nombre: string; email: string }[] = [];
  let objetivo: { id: string; nombre: string; email: string } | null = null;
  if (scope.isAdmin) {
    coordinadores = (await prisma.user.findMany({ where: { habilitado: true }, select: { id: true, nombre: true, email: true }, orderBy: { nombre: "asc" } })).filter((u) => !isAdminEmail(u.email));
    objetivo = coordinadores.find((u) => u.id === searchParams.coordinador) ?? null;
  }
  const alcance = objetivo ? await getScopeForUser(objetivo) : scope;
  const individual = !!objetivo || !scope.isAdmin; // panel de un coordinador (propio o consultado por el administrador)
  const dueno = objetivo?.nombre ?? scope.nombre;

  const [studentsRaw, atencionesRaw] = await Promise.all([
    prisma.student.findMany({ where: alcance.studentWhere, include: withMaterias }),
    prisma.atencion.findMany({ where: alcance.atencionWhere }),
  ]);

  // Normalizamos fechas a "YYYY-MM-DD" para que coincidan con lib/logic.ts
  const students = studentsRaw.map(toStudentDTO);
  const todas = atencionesRaw.map(toAtencionDTO);
  // Las métricas de atención de un coordinador salen de lo que él atendió; el riesgo de cada estudiante se calcula con todos sus casos abiertos.
  const propias = individual ? todas.filter((a) => mismo(a.responsable, dueno)) : todas;

  const k = computeKPIs(students, propias);
  const riesgo = individual ? computeKPIs(students, todas).riskDist : k.riskDist;
  const alerts = computeAlerts(students, todas);

  // Bloques que el administrador le ocultó a este coordinador.
  const ocultos = new Set<PanelClave>(alcance.permisos.panelOcultos);
  const ver = (c: PanelClave) => !ocultos.has(c);

  // Alertas agrupadas por tipo y nivel de riesgo para el gráfico.
  const porTipo = new Map<string, AlertaTipoRow>();
  for (const a of alerts) {
    const fila = porTipo.get(a.tipo) ?? { tipo: a.tipo, alto: 0, medio: 0 };
    if (a.risk === "rojo") fila.alto++; else fila.medio++;
    porTipo.set(a.tipo, fila);
  }
  const alertasPorTipo = [...porTipo.values()].sort((x, y) => y.alto + y.medio - (x.alto + x.medio));
  const alertasHref = scope.isAdmin ? "/alertas?vista=riesgo" : "/alertas";

  const indicadores1 = [
    ver("riesgo") && <Kpi key="riesgo" label="👥 Estudiantes en riesgo" value={riesgo.rojo + riesgo.amarillo} sub={`${riesgo.rojo} en riesgo alto · ${riesgo.amarillo} en riesgo medio`} />,
    ver("cerrados") && <Kpi key="cerrados" label="📂 Casos cerrados" value={`${k.pctCerrados}%`} sub={`${k.nCerrados} de ${k.totalAtenciones} atenciones`} />,
    ver("primerContacto") && <Kpi key="pc" label="✅ Resolución 1er contacto" value={`${k.tasaPrimerContacto}%`} sub="de las atenciones registradas" />,
  ].filter(Boolean);
  const indicadores2 = [
    ver("atencionesPorEstudiante") && <Kpi key="ape" label="📈 Atenciones por estudiante" value={k.promAtencionesPorEstudiante.toFixed(1)} sub={`promedio · ${k.totalAtenciones} ${individual ? (objetivo ? "atenciones de este coordinador" : "atenciones tuyas") : "atenciones totales"}`} />,
    ver("tiempoPromedio") && <Kpi key="tp" label="⏱ Tiempo promedio de atención" value={`${k.tiempoPromedioGeneral} min`} sub="promedio general por atención" />,
    ver("reincidencia") && <Kpi key="re" label="🔄 Reincidencia de consultas" value={`${k.tasaReincidencia}%`} sub="estudiantes con mismo tema recurrente" />,
  ].filter(Boolean);
  const hayIndicadores = indicadores1.length + indicadores2.length > 0;
  const hayGraficos = (["graficoTiempo", "graficoEstado", "graficoAlertas", "graficoTop"] as PanelClave[]).some(ver);

  const globalHref = buildHref("/", { vista });
  const filtro = scope.isAdmin && (
    <HrefSelect
      label="Coordinador"
      current={objetivo ? buildHref("/", { vista, coordinador: objetivo.id }) : globalHref}
      options={[
        { label: "Todos (panel global)", href: globalHref },
        ...coordinadores.map((c) => ({ label: c.nombre, href: buildHref("/", { vista, coordinador: c.id }) })),
      ]}
    />
  );

  const subtitulo =
    objetivo ? `Panel de ${objetivo.nombre}: sus estudiantes y las atenciones que él atendió.`
    : !scope.isAdmin ? "Tu panel: tus estudiantes y las atenciones que tú atendiste."
    : vista === "indicadores" ? "Indicadores clave de riesgo y gestión."
    : vista === "estadisticas" ? "Gráficos, alertas prioritarias y estudiantes con más atenciones."
    : "Resumen de indicadores clave y estado general del proceso.";

  return (
    <>
      <Topbar title="Panel general" subtitle={subtitulo} action={<div className="topbar-actions" style={{ alignItems: "center" }}>{filtro}<TourLauncher /></div>} />
      <div className="content">
        {objetivo && (
          <div className="notice notice-ok" style={{ marginTop: 0 }}>
            Estás viendo el panel de <b>{objetivo.nombre}</b> ({objetivo.email}) tal como lo ve esa persona
            {alcance.carreras && alcance.carreras.length ? <> · carreras: {alcance.carreras.join(", ")}</> : <> · sin carreras asignadas</>}
            {ocultos.size > 0 && <> · {ocultos.size} bloque{ocultos.size === 1 ? "" : "s"} oculto{ocultos.size === 1 ? "" : "s"} para ella o él: {PANEL_BLOQUES.filter((b) => ocultos.has(b.clave)).map((b) => b.label).join(", ")}</>}.
            {" "}<Link href={globalHref} style={{ fontWeight: 600 }}>Volver al panel global</Link>
          </div>
        )}
        {!scope.isAdmin && ocultos.size > 0 && (
          <div className="notice notice-warn" style={{ marginTop: 0 }}>El administrador ocultó {ocultos.size} bloque{ocultos.size === 1 ? "" : "s"} de tu panel.</div>
        )}

        {verIndicadores && (<>
        {indicadores1.length > 0 && (
          <div className="grid kpi-grid kpi-grid-3" style={{ marginBottom: 18 }} data-tour="dash-riesgo">{indicadores1}</div>
        )}
        {indicadores2.length > 0 && (
          <div className="grid kpi-grid kpi-grid-3" style={{ marginBottom: 22 }} data-tour="dash-gestion">{indicadores2}</div>
        )}
        {!hayIndicadores && <div className="card empty-state" style={{ marginBottom: 18 }}>No tienes indicadores habilitados en tu panel. Pídele al administrador que los active.</div>}
        </>)}

        {verEstadisticas && (<>
        {(ver("graficoTiempo") || ver("graficoEstado")) && (
        <div className="grid two-col" style={{ marginBottom: 18 }} data-tour="dash-graficos">
          {ver("graficoTiempo") && (
          <div className="card card-pad">
            <h3 className="section-title">Tiempo promedio por tipo de requerimiento</h3>
            <p className="section-sub">Minutos promedio por atención, según tipo</p>
            <TipoDuracionChart data={k.tiempoPromedioPorTipo} promedioGeneral={k.tiempoPromedioGeneral} />
          </div>
          )}
          {ver("graficoEstado") && (
          <div className="card card-pad">
            <h3 className="section-title">Estado de los casos</h3>
            <p className="section-sub">Distribución abiertos / en seguimiento / cerrados</p>
            <EstadoCasosChart abiertos={k.nAbiertos} seguimiento={k.nSeguimiento} cerrados={k.nCerrados} />
          </div>
          )}
        </div>
        )}

        {(ver("graficoAlertas") || ver("graficoTop")) && (
        <div className="grid two-col">
          {ver("graficoAlertas") && (
          <div className="card card-pad" data-tour="dash-alertas">
            <h3 className="section-title">⚑ Alertas prioritarias</h3>
            <p className="section-sub">Alertas vigentes por tipo y nivel de riesgo · {alerts.length} en total</p>
            <AlertasChart data={alertasPorTipo} />
            {alerts.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <Link href={alertasHref} className="btn">Ver las {alerts.length} alertas →</Link>
              </div>
            )}
          </div>
          )}
          {ver("graficoTop") && (
          <div className="card card-pad" data-tour="dash-top">
            <h3 className="section-title">👤 Estudiantes con más atenciones</h3>
            <p className="section-sub">Cantidad de atenciones registradas por estudiante</p>
            <TopEstudiantesChart data={k.topEstudiantes.map((t) => ({ nombre: t.nombre, count: t.count }))} />
          </div>
          )}
        </div>
        )}
        {!hayGraficos && <div className="card empty-state">No tienes gráficos habilitados en tu panel. Pídele al administrador que los active.</div>}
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
