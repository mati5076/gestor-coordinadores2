"use client";
import { useState } from "react";

const FORMATOS = [
  { f: "xlsx", label: "Excel" },
  { f: "pdf", label: "PDF" },
  { f: "docx", label: "Word" },
];

/** Botones de descarga del reporte del panel (Excel, PDF, Word). `coordinador`: id, «global» o «todos». Solo se muestra al administrador. */
export default function DescargaReporte({ coordinador, compact = false }: { coordinador: string; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function bajar(f: string) {
    setBusy(f); setError("");
    try {
      const res = await fetch(`/api/reportes/panel?formato=${f}&coordinador=${encodeURIComponent(coordinador)}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "No se pudo generar el archivo.");
      const blob = await res.blob();
      const nombre = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `reporte.${f}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      {!compact && <span className="muted" style={{ fontSize: 12.5 }}>Descargar:</span>}
      {FORMATOS.map(({ f, label }) => (
        <button key={f} type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => bajar(f)}>{busy === f ? "Generando…" : label}</button>
      ))}
      {error && <span style={{ color: "var(--danger, #c00)", fontSize: 12 }}>{error}</span>}
    </span>
  );
}
