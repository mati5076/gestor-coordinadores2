import type { CSSProperties } from "react";
import type { SerieMes } from "@/lib/dashboard-extra";

/**
 * Gráficos del Panel general.
 *
 * RENDIMIENTO: antes eran 6 gráficos de Recharts (librería de ~100 kB gzip + ResizeObserver y animaciones por gráfico, todo en el
 * navegador). Ahora son componentes de SERVIDOR que dibujan HTML/CSS/SVG puro: no envían nada de JavaScript, se pintan junto con
 * la página y se ven igual en modo claro y oscuro porque los colores salen de variables CSS (--ch-*, ver globals.css).
 * Las firmas (props) de cada gráfico no cambiaron.
 */

const C = {
  rojo: "var(--rojo)",
  amber: "var(--ch-amber)",
  green: "var(--ch-green)",
  neutral: "var(--ch-neutral)",
  blue: "var(--ch-blue)",
  orange: "var(--ch-orange)",
};
// Acentos del rediseño: azul y naranja primero; verde / gris para el resto.
const BAR_COLORS = [C.blue, C.orange, C.green, C.neutral, C.amber];

const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

/** Escala «bonita» (0 … max) con ~4 divisiones: devuelve las marcas del eje. */
function escala(maxVal: number, divisiones = 4): number[] {
  const m = maxVal > 0 ? maxVal : 1;
  const crudo = m / divisiones;
  const mag = Math.pow(10, Math.floor(Math.log10(crudo)));
  const f = crudo / mag;
  const paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const marcas: number[] = [];
  for (let v = 0; v <= m + paso * 0.999; v += paso) marcas.push(Math.round(v * 100) / 100);
  return marcas;
}

/* ───────── 1. Tiempo promedio por tipo de requerimiento (columnas) ───────── */
export function TipoDuracionChart({ data, promedioGeneral }: { data: { tipo: string; prom: number; n?: number }[]; promedioGeneral?: number }) {
  if (data.length === 0) return <div className="empty-state">Sin atenciones registradas aún.</div>;
  const marcas = escala(Math.max(...data.map((d) => d.prom), promedioGeneral ?? 0));
  const tope = marcas[marcas.length - 1] || 1;
  const pct = (v: number) => `${(v / tope) * 100}%`;
  return (
    <div className="chart-box bc" role="img" aria-label="Tiempo promedio por tipo de requerimiento">
      <div className="bc-plot">
        {marcas.map((v) => (
          <div key={v} className="bc-grid" style={{ bottom: pct(v) }}><span>{v} min</span></div>
        ))}
        {promedioGeneral !== undefined && promedioGeneral > 0 && <div className="bc-ref" style={{ bottom: pct(promedioGeneral) }} title={`Promedio general: ${promedioGeneral} min`} />}
        <div className="bc-cols">
          {data.map((d, i) => (
            <div key={d.tipo} className="bc-col" title={`${d.tipo}: ${d.prom} min${typeof d.n === "number" ? ` · ${d.n} atención(es) en este tipo` : ""}`}>
              <div className="bc-bar" style={{ height: pct(d.prom), background: BAR_COLORS[i % BAR_COLORS.length] }}>
                <span className="bc-val">{d.prom} min</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="bc-x">
        {data.map((d) => <span key={d.tipo}>{d.tipo}</span>)}
      </div>
    </div>
  );
}

/* ───────── 2. Estado de los casos / riesgo (dona CSS + leyenda con porcentajes) ───────── */
type Slice = { name: string; value: number; color: string };

function Donut({ data, caption }: { data: Slice[]; caption: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const visibles = data.filter((d) => d.value > 0).length;
  // conic-gradient con un pequeño hueco entre porciones (como el paddingAngle de antes).
  let fondo = "var(--ch-empty)";
  if (total > 0) {
    const hueco = visibles > 1 ? 2 : 0;
    const partes: string[] = [];
    let ang = 0;
    for (const d of data) {
      if (d.value <= 0) continue;
      const barrido = (d.value / total) * 360;
      const fin = ang + barrido;
      partes.push(`${d.color} ${(ang + hueco / 2).toFixed(2)}deg ${(fin - hueco / 2).toFixed(2)}deg`);
      if (hueco) partes.push(`transparent ${(fin - hueco / 2).toFixed(2)}deg ${(fin + hueco / 2).toFixed(2)}deg`);
      ang = fin;
    }
    fondo = `conic-gradient(from 0deg, ${partes.join(", ")})`;
  }
  return (
    <div className="donut-wrap">
      <div className="donut-plot">
        <div className="donut-ring" style={{ background: fondo }} />
        <div className="donut-center">
          <b>{total}</b>
          <span>{caption}</span>
        </div>
      </div>
      <ul className="donut-legend">
        {data.map((d) => {
          const pct = total ? Math.round((d.value / total) * 100) : 0;
          return (
            <li key={d.name} title={`${d.name}: ${d.value} (${pct}%)`}>
              <div className="dl-top">
                <i style={{ background: d.color }} />
                <span className="dl-name">{d.name}</span>
                <b className="dl-val">{d.value}</b>
                <span className="dl-pct">{pct}%</span>
              </div>
              <div className="dl-bar"><span style={{ width: `${pct}%`, background: d.color }} /></div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EstadoCasosChart({ abiertos, seguimiento, cerrados }: { abiertos: number; seguimiento: number; cerrados: number }) {
  return (
    <Donut
      caption="atenciones"
      data={[
        { name: "Abiertos", value: abiertos, color: C.neutral },
        { name: "En seguimiento", value: seguimiento, color: C.amber },
        { name: "Cerrados", value: cerrados, color: C.green },
      ]}
    />
  );
}

export function RiesgoChart({ verde, amarillo, rojo }: { verde: number; amarillo: number; rojo: number }) {
  return (
    <Donut
      caption="estudiantes"
      data={[
        { name: "Sin riesgo", value: verde, color: C.green },
        { name: "Riesgo medio", value: amarillo, color: C.amber },
        { name: "Riesgo alto", value: rojo, color: C.rojo },
      ]}
    />
  );
}

/* ───────── 3. Alertas prioritarias (barras horizontales apiladas por nivel de riesgo) ───────── */
export type AlertaTipoRow = { tipo: string; alto: number; medio: number };

export function AlertasChart({ data }: { data: AlertaTipoRow[] }) {
  if (data.length === 0) return <div className="empty-state">✅ Sin alertas activas.</div>;
  const max = Math.max(...data.map((d) => d.alto + d.medio), 1);
  return (
    <div className="chart-box hb">
      {data.map((d) => (
        <div key={d.tipo} className="hb-row" title={`${d.tipo}: ${d.alto} riesgo alto · ${d.medio} riesgo medio`}>
          <span className="hb-label">{cut(d.tipo, 28)}</span>
          <div className="hb-track">
            <div className="hb-bar" style={{ width: `${((d.alto + d.medio) / max) * 100}%` }}>
              {d.alto > 0 && <span className="hb-seg" style={{ flexGrow: d.alto, background: C.rojo }}>{d.alto}</span>}
              {d.medio > 0 && <span className="hb-seg" style={{ flexGrow: d.medio, background: C.amber }}>{d.medio}</span>}
            </div>
          </div>
        </div>
      ))}
      <div className="hb-legend">
        <span><i style={{ background: C.rojo }} />Riesgo alto</span>
        <span><i style={{ background: C.amber }} />Riesgo medio</span>
      </div>
    </div>
  );
}

/* ───────── 4. Estudiantes con más atenciones (barras horizontales) ───────── */
export function TopEstudiantesChart({ data }: { data: { nombre: string; count: number }[] }) {
  if (data.length === 0) return <div className="empty-state">Sin datos aún.</div>;
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div className="chart-box hb">
      {data.map((d, i) => (
        <div key={`${d.nombre}-${i}`} className="hb-row" title={`${d.nombre}: ${d.count} atención(es)`}>
          <span className="hb-label">{cut(d.nombre, 26)}</span>
          <div className="hb-track">
            <div className="hb-bar hb-simple" style={{ width: `${(d.count / max) * 100}%`, background: i === 0 ? C.orange : C.blue, opacity: i === 0 ? 1 : Math.max(0.45, 0.9 - i * 0.12) }} />
            <b className="hb-end">{d.count}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ───────── 5. Registradas vs cerradas por mes (áreas SVG) ───────── */
const W = 640, H = 290, ML = 34, MR = 18, MT = 26, MB = 28;

/** Curva suave que no se pasa de los puntos (interpolación monótona, como `type="monotone"`). */
function curva(pts: [number, number][]): string {
  const n = pts.length;
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  const t: number[] = new Array(n);
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const tau = 3 / Math.sqrt(s); t[i] = tau * a * m[i]; t[i + 1] = tau * b * m[i]; }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    d += `C${(x0 + h).toFixed(1)},${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

export function AtencionesLineChart({ data }: { data: SerieMes[] }) {
  const hay = data.some((d) => d.registradas > 0 || d.cerradas > 0);
  if (!hay) return <div className="empty-state">Sin atenciones en los últimos meses.</div>;
  const pico = data.reduce((m, d) => (d.registradas > m.registradas ? d : m), data[0]);
  const marcas = escala(Math.max(...data.map((d) => Math.max(d.registradas, d.cerradas))), 4).filter((v) => Number.isInteger(v));
  const tope = marcas[marcas.length - 1] || 1;
  const base = H - MB;
  const ancho = (W - ML - MR) / data.length;
  const X = (i: number) => ML + ancho * (i + 0.5);
  const Y = (v: number) => MT + (base - MT) * (1 - v / tope);
  const serie = (k: "registradas" | "cerradas") => data.map((d, i) => [X(i), Y(d[k])] as [number, number]);
  const area = (pts: [number, number][]) => `${curva(pts)}L${pts[pts.length - 1][0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z`;
  const reg = serie("registradas"), cer = serie("cerradas");
  const estiloLinea = (color: string): CSSProperties => ({ stroke: color, fill: "none", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" });
  return (
    <div className="chart-box">
      <svg className="lc-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Atenciones registradas frente a casos cerrados por mes">
        <defs>
          <linearGradient id="gradRegistradas" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ch-blue)" stopOpacity={0.32} />
            <stop offset="100%" stopColor="var(--ch-blue)" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="gradCerradas" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ch-orange)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--ch-orange)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={ML} x2={W - MR} y1={Y(v)} y2={Y(v)} className="lc-grid" />
            <text x={ML - 8} y={Y(v) + 4} textAnchor="end" className="lc-tick">{v}</text>
          </g>
        ))}
        {data.map((d, i) => <text key={d.key} x={X(i)} y={H - 8} textAnchor="middle" className="lc-tick lc-x">{d.mes}</text>)}
        <path d={area(reg)} fill="url(#gradRegistradas)" />
        <path d={area(cer)} fill="url(#gradCerradas)" />
        <path d={curva(reg)} style={estiloLinea("var(--ch-blue)")} />
        <path d={curva(cer)} style={estiloLinea("var(--ch-orange)")} />
        {data.map((d, i) => (
          <g key={d.key}>
            <circle cx={X(i)} cy={Y(d.registradas)} r={3.5} className="lc-dot" style={{ stroke: "var(--ch-blue)" }}><title>{`${d.mes} · Registradas: ${d.registradas}`}</title></circle>
            <circle cx={X(i)} cy={Y(d.cerradas)} r={3.5} className="lc-dot" style={{ stroke: "var(--ch-orange)" }}><title>{`${d.mes} · Cerradas: ${d.cerradas}`}</title></circle>
          </g>
        ))}
        {pico.registradas > 0 && (
          <g>
            <circle cx={X(data.indexOf(pico))} cy={Y(pico.registradas)} r={6} style={{ fill: "var(--ch-blue)", stroke: "var(--surface)", strokeWidth: 3 }} />
            <text x={X(data.indexOf(pico))} y={Y(pico.registradas) - 12} textAnchor="middle" className="chart-bar-label">{pico.registradas}</text>
          </g>
        )}
      </svg>
    </div>
  );
}
