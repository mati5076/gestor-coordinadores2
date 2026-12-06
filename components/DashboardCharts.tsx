"use client";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
  LabelList, ReferenceLine, ReferenceDot, Legend, AreaChart, Area,
} from "recharts";
import type { SerieMes } from "@/lib/dashboard-extra";

/**
 * Gráficos del Panel general. Los colores salen de variables CSS (--ch-*) definidas en globals.css,
 * así se ven bien tanto en modo normal como en modo oscuro sin volver a dibujar nada.
 */

const C = {
  red: "var(--primary)",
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

type TipPayload = { name?: string; value?: number | string; color?: string; payload?: Record<string, unknown>; dataKey?: string };

/** Tooltip con el estilo de la página (tarjeta con sombra). */
function Tip({ active, payload, label, unit = "", extra }: {
  active?: boolean; payload?: TipPayload[]; label?: string; unit?: string; extra?: (p: Record<string, unknown>) => string | null;
}) {
  if (!active || !payload?.length) return null;
  const ex = payload[0].payload && extra ? extra(payload[0].payload) : null;
  return (
    <div className="chart-tip">
      {label && <b>{label}</b>}
      {payload.map((p, i) => (
        <div key={i} className="chart-tip-row">
          <i style={{ background: p.color }} />
          <span>{p.name}</span>
          <b>{p.value}{unit}</b>
        </div>
      ))}
      {ex && <small>{ex}</small>}
    </div>
  );
}

/* ───────── 1. Tiempo promedio por tipo de requerimiento (columnas) ───────── */
export function TipoDuracionChart({ data, promedioGeneral }: { data: { tipo: string; prom: number; n?: number }[]; promedioGeneral?: number }) {
  if (data.length === 0) return <div className="empty-state">Sin atenciones registradas aún.</div>;
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height={270}>
        <BarChart data={data} margin={{ top: 26, right: 16, left: 0, bottom: 4 }} barCategoryGap="32%">
          <CartesianGrid strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="tipo" tick={{ fontSize: 11 }} interval={0} axisLine={false} tickLine={false} tickMargin={8} />
          <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v} min`} width={52} allowDecimals />
          <Tooltip cursor={{ fill: "var(--ch-cursor)" }} content={<Tip unit=" min" extra={(p) => (typeof p.n === "number" ? `${p.n} atención(es) en este tipo` : null)} />} />
          {promedioGeneral !== undefined && promedioGeneral > 0 && (
            <ReferenceLine y={promedioGeneral} stroke="var(--ch-neutral)" strokeDasharray="5 4" ifOverflow="extendDomain" />
          )}
          <Bar dataKey="prom" name="Promedio" radius={[8, 8, 0, 0]} maxBarSize={64}>
            {data.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
            <LabelList dataKey="prom" position="top" formatter={(v: number) => `${v} min`} className="chart-bar-label" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ───────── 2. Estado de los casos (dona + leyenda con porcentajes) ───────── */
type Slice = { name: string; value: number; color: string };

function Donut({ data, caption }: { data: Slice[]; caption: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const drawn = total === 0 ? [{ name: "Sin datos", value: 1, color: "var(--ch-empty)" }] : data;
  const visibles = data.filter((d) => d.value > 0).length;
  return (
    <div className="donut-wrap">
      <div className="donut-plot">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={drawn} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="94%" paddingAngle={visibles > 1 ? 3 : 0} cornerRadius={visibles > 1 ? 5 : 0} stroke="none" startAngle={90} endAngle={-270}>
              {drawn.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            {total > 0 && <Tooltip content={<Tip />} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <b>{total}</b>
          <span>{caption}</span>
        </div>
      </div>
      <ul className="donut-legend">
        {data.map((d) => {
          const pct = total ? Math.round((d.value / total) * 100) : 0;
          return (
            <li key={d.name}>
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
  const rows = data.map((d) => ({ ...d, label: cut(d.tipo, 28) }));
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 52 + 70)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 28, left: 4, bottom: 0 }} barCategoryGap="30%">
          <CartesianGrid strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={176} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "var(--ch-cursor)" }} content={<Tip extra={(p) => (typeof p.tipo === "string" ? p.tipo : null)} />} />
          <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
          <Bar dataKey="alto" name="Riesgo alto" stackId="a" fill={C.rojo} maxBarSize={30}>
            <LabelList dataKey="alto" position="center" formatter={(v: number) => (v > 0 ? v : "")} className="chart-bar-label-in" />
          </Bar>
          <Bar dataKey="medio" name="Riesgo medio" stackId="a" fill={C.amber} radius={[0, 8, 8, 0]} maxBarSize={30}>
            <LabelList dataKey="medio" position="center" formatter={(v: number) => (v > 0 ? v : "")} className="chart-bar-label-in" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ───────── 4. Estudiantes con más atenciones (barras horizontales) ───────── */
export function TopEstudiantesChart({ data }: { data: { nombre: string; count: number }[] }) {
  if (data.length === 0) return <div className="empty-state">Sin datos aún.</div>;
  const rows = data.map((d) => ({ ...d, label: cut(d.nombre, 26) }));
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 52 + 40)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 0 }} barCategoryGap="30%">
          <CartesianGrid strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={170} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "var(--ch-cursor)" }} content={<Tip extra={(p) => (typeof p.nombre === "string" ? p.nombre : null)} />} />
          <Bar dataKey="count" name="Atenciones" radius={[0, 8, 8, 0]} maxBarSize={28}>
            {rows.map((_, i) => <Cell key={i} fill={i === 0 ? C.orange : C.blue} fillOpacity={i === 0 ? 1 : Math.max(0.45, 0.9 - i * 0.12)} />)}
            <LabelList dataKey="count" position="right" className="chart-bar-label" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ───────── 5. Gráfico de líneas comparativo: atenciones registradas vs casos cerrados por mes ───────── */
export function AtencionesLineChart({ data }: { data: SerieMes[] }) {
  const hay = data.some((d) => d.registradas > 0 || d.cerradas > 0);
  if (!hay) return <div className="empty-state">Sin atenciones en los últimos meses.</div>;
  // Punto más alto de «registradas»: se destaca con su valor, como en la referencia.
  const pico = data.reduce((m, d) => (d.registradas > m.registradas ? d : m), data[0]);
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height={290}>
        <AreaChart data={data} margin={{ top: 26, right: 18, left: 0, bottom: 4 }}>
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
          <CartesianGrid strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="mes" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} tickMargin={8} />
          <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} width={34} />
          <Tooltip cursor={{ stroke: "var(--line-strong)", strokeDasharray: "4 4" }} content={<Tip />} />
          <Area type="monotone" dataKey="registradas" name="Registradas" stroke="var(--ch-blue)" strokeWidth={3} fill="url(#gradRegistradas)"
            dot={{ r: 3.5, fill: "var(--surface)", stroke: "var(--ch-blue)", strokeWidth: 2 }} activeDot={{ r: 6 }} />
          <Area type="monotone" dataKey="cerradas" name="Cerradas" stroke="var(--ch-orange)" strokeWidth={3} fill="url(#gradCerradas)"
            dot={{ r: 3.5, fill: "var(--surface)", stroke: "var(--ch-orange)", strokeWidth: 2 }} activeDot={{ r: 6 }} />
          {pico.registradas > 0 && (
            <ReferenceDot x={pico.mes} y={pico.registradas} r={6} fill="var(--ch-blue)" stroke="var(--surface)" strokeWidth={3}
              label={{ value: String(pico.registradas), position: "top", className: "chart-bar-label", fontSize: 12.5 }} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
