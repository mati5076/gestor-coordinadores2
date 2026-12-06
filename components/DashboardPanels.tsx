import Link from "next/link";
import Icon from "@/components/Icon";
import { EstadoBadge, fmtDate, initials } from "@/components/ui";
import { fmtSegundos } from "@/lib/duration";
import type { IconName } from "@/lib/nav";
import type { CarreraAtenciones, RecienteRow, SeguimientoItem, TopEstudianteRow } from "@/lib/dashboard-extra";

// Piezas de presentación del Panel general rediseñado (sin datos de servidor: reciben todo por props).

/** Tarjeta de indicador: icono en azul/naranja, valor grande, detalle y, si es un porcentaje, una barra de avance. */
export function Kpi({ icon, tone = "blue", label, value, sub, pill, progress }: {
  icon: IconName; tone?: "blue" | "orange"; label: string; value: string | number; sub: string; pill?: string; progress?: number;
}) {
  return (
    <div className="card kpi-card">
      <div className="kpi-top">
        <span className={`kpi-ic ${tone}`}><Icon name={icon} size={19} /></span>
        <span className="kpi-label">{label}</span>
        {pill && <span className={`kpi-pill ${tone}`}>{pill}</span>}
      </div>
      <span className="kpi-value">{value}</span>
      {progress !== undefined && (
        <div className="kpi-bar" aria-hidden="true"><span className={tone} style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} /></div>
      )}
      <span className="kpi-sub">{sub}</span>
    </div>
  );
}

/** Indicador ancho: carreras con más atenciones (top 3, con barra proporcional al líder). */
export function KpiCarreras({ rows }: { rows: CarreraAtenciones[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card kpi-card kpi-wide" data-tour="dash-carreras">
      <div className="kpi-top">
        <span className="kpi-ic orange"><Icon name="book" size={19} /></span>
        <span className="kpi-label">Carreras con más atenciones</span>
        {rows[0] && <span className="kpi-pill orange">{rows[0].count} en la #1</span>}
      </div>
      {rows.length === 0 ? <span className="kpi-sub">Sin atenciones registradas aún.</span> : (
        <ol className="carrera-list">
          {rows.map((r, i) => (
            <li key={r.carrera}>
              <span className={`top-rank r${i + 1}`}>{i + 1}</span>
              <span className="carrera-name">{r.carrera}</span>
              <span className="carrera-bar"><i className={i === 0 ? "orange" : "blue"} style={{ width: `${(r.count / max) * 100}%` }} /></span>
              <b className="carrera-count">{r.count}</b>
              <span className="carrera-pct">{r.pct}%</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Panel derecho: los 5 estudiantes con más atenciones. */
export function TopStudentsPanel({ rows, href = "/estudiantes" }: { rows: TopEstudianteRow[]; href?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card card-pad" data-tour="dash-top">
      <div className="panel-head">
        <h3 className="section-title">Estudiantes con más atenciones</h3>
        <Link href={href} className="panel-link">Ver todos</Link>
      </div>
      {rows.length === 0 ? <div className="empty-state" style={{ padding: "26px 10px" }}>Sin datos aún.</div> : (
        <ol className="top-list">
          {rows.map((r, i) => (
            <li key={r.rut}>
              <Link href={`/estudiantes/${r.rut}`} className="top-row">
                <span className={`top-rank r${i + 1}`}>{i + 1}</span>
                <span className="avatar top-avatar">{initials(r.nombre)}</span>
                <span className="top-main">
                  <b>{r.nombre}</b>
                  <span>{r.carrera || "Sin carrera"}</span>
                  <span className="top-bar"><i style={{ width: `${(r.count / max) * 100}%` }} /></span>
                </span>
                <span className="top-count">{r.count}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const diasTexto = (d: number) =>
  d === 0 ? "Hoy" : d === 1 ? "Mañana" : d === -1 ? "Ayer" : d > 0 ? `En ${d} días` : `Hace ${-d} días`;

/** Panel derecho: seguimientos comprometidos (equivalente a «Upcoming Deadlines»). */
export function DeadlinesPanel({ items, href = "/atenciones?vista=estado" }: { items: SeguimientoItem[]; href?: string }) {
  return (
    <div className="card card-pad" data-tour="dash-seguimientos">
      <div className="panel-head">
        <h3 className="section-title">Próximos seguimientos</h3>
        <Link href={href} className="panel-link">Ver casos</Link>
      </div>
      {items.length === 0 ? <div className="empty-state" style={{ padding: "26px 10px" }}>No hay seguimientos comprometidos.</div> : (
        <ul className="dead-list">
          {items.map((d) => {
            const [, mm, dd] = d.fecha.split("-");
            const mes = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"][Number(mm) - 1];
            return (
              <li key={d.id} className={`dead-row ${d.vencido ? "late" : d.dias <= 2 ? "soon" : ""}`}>
                <span className="dead-date"><b>{dd}</b><i>{mes}</i></span>
                <span className="dead-main">
                  <b>{d.tema}</b>
                  <span>{d.nombre}</span>
                </span>
                <span className="dead-when">{diasTexto(d.dias)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Tabla inferior: registros (atenciones) más recientes. */
export function RecentTable({ rows, href = "/atenciones" }: { rows: RecienteRow[]; href?: string }) {
  return (
    <div className="card card-pad" data-tour="dash-recientes">
      <div className="panel-head">
        <div>
          <h3 className="section-title">Atenciones recientes</h3>
          <p className="section-sub" style={{ marginBottom: 0 }}>Los últimos registros de atención</p>
        </div>
        <Link href={href} className="btn btn-sm">Ver todas →</Link>
      </div>
      {rows.length === 0 ? <div className="empty-state">Aún no hay atenciones registradas.</div> : (
        <div className="recent-wrap">
          <table className="recent-table">
            <thead>
              <tr><th>Estudiante</th><th>Tipo</th><th>Tema</th><th>Responsable</th><th>Fecha</th><th>Duración</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={`/estudiantes/${r.studentRut}`} className="stu-name-cell">
                      <span className="avatar">{initials(r.nombre)}</span>
                      <span className="stu-cell-text"><b>{r.nombre}</b><span>{r.carrera}</span></span>
                    </Link>
                  </td>
                  <td><span className={`tipo-tag t-${r.tipo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`}>{r.tipo}</span></td>
                  <td className="cell-tema">{r.tema}</td>
                  <td className="muted">{r.responsable}</td>
                  <td className="muted">{fmtDate(r.fecha)}</td>
                  <td className="muted">{fmtSegundos(r.duracionSeg)}</td>
                  <td><EstadoBadge estado={r.estado} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
