import Link from "next/link";
import { fmtMin } from "@/lib/duration";
import type { KPIs } from "@/lib/logic";
import type { PanelClave } from "@/lib/permisos";
import type { CarreraAtenciones, RecienteRow, SeguimientoItem, SerieMes, TopEstudianteRow } from "@/lib/dashboard-extra";
import {
  AtencionesLineChart, TipoDuracionChart, EstadoCasosChart, AlertasChart, RiesgoChart, TopEstudiantesChart,
} from "@/components/DashboardCharts";
import { Kpi, KpiCarreras, TopStudentsPanel, DeadlinesPanel, RecentTable } from "@/components/DashboardPanels";

export type DashboardViewProps = {
  /** "" = resumen completo · "indicadores" = solo indicadores · "estadisticas" = solo gráficos. */
  vista: "" | "indicadores" | "estadisticas";
  /** true = panel de un coordinador (propio o consultado por el administrador). */
  individual: boolean;
  /** true = el administrador está mirando el panel de un coordinador en específico. */
  consultado: boolean;
  /** Bloques que el administrador le ocultó a este coordinador. */
  ocultos: PanelClave[];
  k: KPIs;
  riesgo: Record<"verde" | "amarillo" | "rojo", number>;
  totalAlertas: number;
  alertasPorTipo: { tipo: string; alto: number; medio: number }[];
  alertasHref: string;
  serie: SerieMes[];
  seguimientos: SeguimientoItem[];
  recientes: RecienteRow[];
  top: TopEstudianteRow[];
  carreras: CarreraAtenciones[];
};

/**
 * Cuerpo del Panel general rediseñado: indicadores arriba, gráfico de líneas comparativo, gráficos de estado / tiempo / alertas,
 * panel derecho (estudiantes con más atenciones + próximos seguimientos) y tabla inferior de atenciones recientes.
 * Solo recibe datos ya calculados; la página (app/page.tsx) los lee del servidor.
 */
export default function DashboardView(p: DashboardViewProps) {
  const { k, riesgo, vista, individual, consultado } = p;
  const ocultos = new Set(p.ocultos);
  const ver = (c: PanelClave) => !ocultos.has(c);
  const verIndicadores = vista !== "estadisticas";
  const verEstadisticas = vista !== "indicadores";
  const lateral = vista === "";

  const indicadores1 = [
    ver("riesgo") && <Kpi key="riesgo" icon="alert" tone="orange" label="Estudiantes en riesgo" value={riesgo.rojo + riesgo.amarillo} pill={`${riesgo.rojo} alto`} sub={`${riesgo.rojo} en riesgo alto · ${riesgo.amarillo} en riesgo medio`} />,
    ver("cerrados") && <Kpi key="cerrados" icon="checkCircle" tone="blue" label="Casos cerrados" value={`${k.pctCerrados}%`} progress={k.pctCerrados} sub={`${k.nCerrados} de ${k.totalAtenciones} atenciones`} />,
    ver("primerContacto") && <Kpi key="pc" icon="userCheck" tone="orange" label="Resolución 1er contacto" value={`${k.tasaPrimerContacto}%`} progress={k.tasaPrimerContacto} sub="de las atenciones registradas" />,
  ].filter(Boolean);
  const indicadores2 = [
    ver("atencionesPorEstudiante") && <Kpi key="ape" icon="trendingUp" tone="blue" label="Atenciones por estudiante" value={k.promAtencionesPorEstudiante.toFixed(1)} sub={`promedio · ${k.totalAtenciones} ${individual ? (consultado ? "atenciones de este coordinador" : "atenciones tuyas") : "atenciones totales"}`} />,
    ver("tiempoPromedio") && <Kpi key="tp" icon="clock" tone="orange" label="Tiempo promedio de atención" value={fmtMin(k.tiempoPromedioGeneral)} sub="promedio general por atención" />,
    ver("reincidencia") && <Kpi key="re" icon="history" tone="blue" label="Reincidencia de consultas" value={`${k.tasaReincidencia}%`} progress={k.tasaReincidencia} sub="estudiantes con mismo tema recurrente" />,
  ].filter(Boolean);
  const hayIndicadores = indicadores1.length + indicadores2.length > 0;
  const hayGraficos = (["graficoTiempo", "graficoEstado", "graficoAlertas", "graficoTop"] as PanelClave[]).some(ver);

  const totReg = p.serie.reduce((s, d) => s + d.registradas, 0);
  const totCer = p.serie.reduce((s, d) => s + d.cerradas, 0);
  const topPanel = lateral && ver("graficoTop");

  return (
    <div className={`dash-grid ${lateral ? "" : "no-side"}`}>
      <div className="dash-main">
        {verIndicadores && (<>
          {indicadores1.length > 0 && <div className="grid kpi-grid kpi-grid-3" data-tour="dash-riesgo">{indicadores1}</div>}
          {indicadores2.length > 0 && <div className="grid kpi-grid kpi-grid-3" data-tour="dash-gestion">{indicadores2}</div>}
          {ver("atencionesPorEstudiante") && <KpiCarreras rows={p.carreras} />}
          {!hayIndicadores && <div className="card empty-state">No tienes indicadores habilitados en tu panel. Pídele al administrador que los active.</div>}
        </>)}

        {verEstadisticas && hayGraficos && (<>
          <div className="card card-pad" data-tour="dash-graficos">
            <div className="panel-head">
              <div>
                <h3 className="section-title">Atenciones por mes</h3>
                <p className="section-sub" style={{ marginBottom: 0 }}>Registradas frente a casos cerrados · últimos 6 meses</p>
              </div>
              <div className="legend-pills">
                <span className="lp blue"><i />Registradas <b>{totReg}</b></span>
                <span className="lp orange"><i />Cerradas <b>{totCer}</b></span>
              </div>
            </div>
            <AtencionesLineChart data={p.serie} />
          </div>

          {(ver("graficoEstado") || ver("graficoTiempo")) && (
            <div className="grid two-col">
              {ver("graficoEstado") && (
                <div className="card card-pad">
                  <h3 className="section-title">Estado de los casos</h3>
                  <p className="section-sub">Abiertos / en seguimiento / cerrados</p>
                  <EstadoCasosChart abiertos={k.nAbiertos} seguimiento={k.nSeguimiento} cerrados={k.nCerrados} />
                </div>
              )}
              {ver("graficoTiempo") && (
                <div className="card card-pad">
                  <h3 className="section-title">Tiempo por tipo de requerimiento</h3>
                  <p className="section-sub">Minutos promedio por atención, según tipo</p>
                  <TipoDuracionChart data={k.tiempoPromedioPorTipo} promedioGeneral={k.tiempoPromedioGeneral} />
                </div>
              )}
            </div>
          )}

          {(ver("graficoAlertas") || ver("riesgo")) && (
            <div className="grid two-col">
              {ver("graficoAlertas") && (
                <div className="card card-pad" data-tour="dash-alertas">
                  <h3 className="section-title">Alertas prioritarias</h3>
                  <p className="section-sub">Vigentes por tipo y nivel de riesgo · {p.totalAlertas} en total</p>
                  <AlertasChart data={p.alertasPorTipo} />
                  {p.totalAlertas > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <Link href={p.alertasHref} className="btn btn-sm">Ver las {p.totalAlertas} alertas →</Link>
                    </div>
                  )}
                </div>
              )}
              {ver("riesgo") && (
                <div className="card card-pad">
                  <h3 className="section-title">Riesgo de los estudiantes</h3>
                  <p className="section-sub">Distribución por nivel de riesgo</p>
                  <RiesgoChart verde={riesgo.verde} amarillo={riesgo.amarillo} rojo={riesgo.rojo} />
                </div>
              )}
            </div>
          )}

          {vista === "estadisticas" && ver("graficoTop") && (
            <div className="card card-pad" data-tour="dash-top">
              <h3 className="section-title">Estudiantes con más atenciones</h3>
              <p className="section-sub">Cantidad de atenciones registradas por estudiante</p>
              <TopEstudiantesChart data={p.top.map((t) => ({ nombre: t.nombre, count: t.count }))} />
            </div>
          )}
        </>)}
        {verEstadisticas && !hayGraficos && <div className="card empty-state">No tienes gráficos habilitados en tu panel. Pídele al administrador que los active.</div>}
      </div>

      {lateral && (
        <aside className="dash-side" aria-label="Estudiantes destacados y próximos seguimientos">
          {topPanel && <TopStudentsPanel rows={p.top} />}
          <DeadlinesPanel items={p.seguimientos} />
        </aside>
      )}

      {lateral && <div className="dash-full"><RecentTable rows={p.recientes} /></div>}
    </div>
  );
}
