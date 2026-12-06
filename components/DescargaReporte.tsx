"use client";
import { useState } from "react";

/** Botón de descarga del reporte del panel, solo en PDF (formato INACAP). `coordinador`: id, «global» o «todos». Solo se muestra al administrador. */
export default function DescargaReporte({ coordinador, compact = false }: { coordinador: string; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function bajar(f: string = "pdf") {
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
      <button type="button" className="btn btn-sm btn-primary" disabled={busy !== null} onClick={() => bajar("pdf")}>{busy ? "Generando PDF…" : compact ? "PDF" : "Descargar PDF"}</button>
      {error && <span style={{ color: "var(--danger, #c00)", fontSize: 12 }}>{error}</span>}
    </span>
  );
}
