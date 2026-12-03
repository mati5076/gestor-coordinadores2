import Link from "next/link";

export type Crumb = { label: string; href?: string };
export type ChipLink = { label: string; href: string; active: boolean; count?: number };

/** Ruta de navegación (Áreas › Informática › …) y, opcionalmente, una fila de chips para afinar (p. ej. carreras del área). */
export default function SegmentCrumbs({ trail, chipsLabel, chips }: { trail: Crumb[]; chipsLabel?: string; chips?: ChipLink[] }) {
  return (
    <>
      <nav className="crumbs" aria-label="Ruta de filtros">
        {trail.map((c, i) => (
          <span key={i} style={{ display: "contents" }}>
            {i > 0 && <span className="sep">›</span>}
            {c.href ? <Link href={c.href}>{c.label}</Link> : <span className="now">{c.label}</span>}
          </span>
        ))}
      </nav>
      {chips && chips.length > 1 && (
        <div className="chip-row" data-tour="segmento-chips">
          {chipsLabel && <span className="lbl">{chipsLabel}</span>}
          {chips.map((c, i) => (
            <Link key={i} href={c.href} className={`chip-link ${c.active ? "active" : ""}`}>
              {c.label}
              {c.count !== undefined && <span className="n">{c.count}</span>}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
