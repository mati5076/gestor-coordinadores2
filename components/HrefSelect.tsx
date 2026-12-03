"use client";
import { useRouter } from "next/navigation";

export type HrefOption = { label: string; href: string };

/** Lista desplegable que navega (cada opción es una dirección ya armada en el servidor). Sirve para afinar por carrera o estudiante. */
export default function HrefSelect({ label, current, options }: { label: string; current: string; options: HrefOption[] }) {
  const router = useRouter();
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, color: "var(--ink-soft)" }}>
      {label}
      <select className="select-sm" value={current} onChange={(e) => router.push(e.target.value)} aria-label={label} style={{ maxWidth: 320 }}>
        {options.map((o) => <option key={o.href} value={o.href}>{o.label}</option>)}
      </select>
    </label>
  );
}
