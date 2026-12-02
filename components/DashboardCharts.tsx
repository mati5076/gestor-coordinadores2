"use client";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

type Slice = { name: string; value: number; color: string };

export function TipoDuracionChart({ data }: { data: { tipo: string; prom: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#EEEEEE" vertical={false} />
        <XAxis dataKey="tipo" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} unit=" min" width={56} />
        <Tooltip cursor={{ fill: "rgba(227,6,19,.06)" }} formatter={(v: number) => [`${v} min`, "Promedio"]} />
        <Bar dataKey="prom" fill="#E30613" radius={[6, 6, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Gráfico de dona con el total al centro y una leyenda con la cantidad de cada parte. */
function Donut({ data, caption }: { data: Slice[]; caption: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div>
      <div style={{ position: "relative", height: 190 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={data.filter((d) => d.value > 0).length > 1 ? 3 : 0} stroke="none">
              {data.map((d, i) => (
                <Cell key={i} fill={d.color} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <b>{total}</b>
          <span>{caption}</span>
        </div>
      </div>
      <div className="donut-legend">
        {data.map((d) => (
          <span key={d.name}>
            <i style={{ background: d.color }} />
            {d.name} <b>{d.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function EstadoCasosChart({ abiertos, seguimiento, cerrados }: { abiertos: number; seguimiento: number; cerrados: number }) {
  return (
    <Donut
      caption="atenciones"
      data={[
        { name: "Abiertos", value: abiertos, color: "#4A4A4A" },
        { name: "En seguimiento", value: seguimiento, color: "#B8860B" },
        { name: "Cerrados", value: cerrados, color: "#2F9E44" },
      ]}
    />
  );
}

export function RiesgoChart({ verde, amarillo, rojo }: { verde: number; amarillo: number; rojo: number }) {
  return (
    <Donut
      caption="estudiantes"
      data={[
        { name: "Sin riesgo", value: verde, color: "#2F9E44" },
        { name: "Riesgo medio", value: amarillo, color: "#B8860B" },
        { name: "Riesgo alto", value: rojo, color: "#D14343" },
      ]}
    />
  );
}
