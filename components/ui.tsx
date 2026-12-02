import { RiskLevel, RISK_LABEL } from "@/lib/logic";

export function RiskChip({ level }: { level: RiskLevel }) {
  return (
    <span className={`chip chip-${level}`}>
      <span className="dot" /> {RISK_LABEL[level]}
    </span>
  );
}

const ESTADO_LABEL: Record<string, string> = { abierto: "Abierto", seguimiento: "En seguimiento", cerrado: "Cerrado" };
export function EstadoBadge({ estado }: { estado: string }) {
  return <span className={`badge ${estado}`}>{ESTADO_LABEL[estado] ?? estado}</span>;
}

// Fechas siempre en día/mes/año (ver lib/dates.ts).
export { fmtDate, fmtDateTime } from "@/lib/dates";

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
}

export function Topbar({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <div className="topbar" data-tour="topbar">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
