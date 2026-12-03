"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";

export type PickerItem = {
  key: string;
  label: string;
  /** Texto pequeño bajo el nombre (p. ej. "3 carreras"). */
  sub?: string;
  /** Texto de la etiqueta de conteo (p. ej. "12 estudiantes"). */
  countText: string;
  /** Si es 0 la tarjeta se ve apagada (sigue siendo seleccionable). */
  count: number;
  href: string;
  muted?: boolean;
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Tarjetas para elegir un segmento (área, carrera, estudiante, estado…). Con `searchable` agrega un buscador. */
export default function SegmentPicker({ title, subtitle, items, searchable, emptyText }: { title: string; subtitle?: string; items: PickerItem[]; searchable?: boolean; emptyText: string }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const n = norm(q.trim());
    return n ? items.filter((i) => norm(`${i.label} ${i.sub ?? ""}`).includes(n)) : items;
  }, [items, q]);

  return (
    <section data-tour="segmentos">
      <div className="seg-head">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {searchable && items.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <label className="search-box">
            <Icon name="search" size={15} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" aria-label="Buscar" />
          </label>
        </div>
      )}
      {items.length === 0 ? (
        <div className="card empty-state">{emptyText}</div>
      ) : list.length === 0 ? (
        <div className="card empty-state">Nada coincide con la búsqueda.</div>
      ) : (
        <div className="seg-grid">
          {list.map((i) => (
            <Link key={i.key} href={i.href} className={`seg-card ${i.count === 0 ? "is-empty" : ""} ${i.muted ? "is-muted" : ""}`}>
              <b>{i.label}</b>
              {i.sub && <span className="seg-sub">{i.sub}</span>}
              <span className="seg-count">{i.countText}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
