"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { EstadoBadge, fmtDate } from "@/components/ui";
import { formatRut, rutMatchesQuery } from "@/lib/rut";
import { fmtSegundos } from "@/lib/duration";

export type AtencionListRow = {
  id: string;
  studentRut: string;
  studentNombre: string;
  studentMatricula: string;
  carrera: string;
  /** Área de la carrera (vacío si aún no tiene). */
  area: string;
  fecha: string; // YYYY-MM-DD (se muestra como dd/mm/aaaa)
  tipo: string;
  tema: string;
  duracionMin: number;
  /** Segundos exactos del cronómetro de la atención (null en atenciones antiguas). */
  duracionSeg: number | null;
  /** Segundos exactos que llevaba abierto el caso cuando se cerró (congelado; null si no está cerrado). */
  tiempoCierreSeg: number | null;
  responsable: string;
  estado: string;
};

// Sin tildes y en minúsculas, para que "sepulveda" encuentre "Sepúlveda"
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
  </svg>
);

export default function AtencionesView({ rows }: { rows: AtencionListRow[] }) {
  const [query, setQuery] = useState("");
  const [estado, setEstado] = useState("todos");

  const list = useMemo(() => {
    const q = norm(query.trim());
    return rows.filter((a) => {
      if (estado !== "todos" && a.estado !== estado) return false;
      if (!q) return true;
      return (
        rutMatchesQuery(a.studentRut, q) ||
        [a.studentNombre, a.studentRut, formatRut(a.studentRut), a.studentMatricula, a.carrera, a.area, a.tipo, a.tema, a.responsable, fmtDate(a.fecha)].some((v) => norm(v).includes(q))
      );
    });
  }, [rows, query, estado]);

  const hayFiltros = query.trim() !== "" || estado !== "todos";

  return (
    <>
      <div className="filters-row" style={{ marginBottom: 12 }} data-tour="aten-filtros">
        <label className="search-box">
          <SearchIcon />
          <input type="search" placeholder="Buscar RUT, estudiante, carrera, tema…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar atenciones" />
        </label>
        <select className="select-sm" value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Filtrar por estado">
          <option value="todos">Todos los estados</option>
          <option value="abierto">Abierto</option>
          <option value="seguimiento">En seguimiento</option>
          <option value="cerrado">Cerrado</option>
        </select>
        {hayFiltros && <button type="button" className="btn btn-sm" onClick={() => { setQuery(""); setEstado("todos"); }}>Limpiar filtros</button>}
        <span className="muted" style={{ fontSize: 12.5, marginLeft: "auto" }}>
          {list.length} de {rows.length} atención{rows.length === 1 ? "" : "es"}
        </span>
      </div>

      <div className="card" style={{ overflowX: "auto" }} data-tour="aten-tabla">
        {rows.length === 0 ? (
          <div className="empty-state">Aún no hay atenciones registradas.</div>
        ) : list.length === 0 ? (
          <div className="empty-state">Ninguna atención coincide con la búsqueda o el filtro.</div>
        ) : (
          <table className="stack-table aten-table">
            <thead><tr><th>Fecha</th><th>Estudiante</th><th>RUT</th><th>Carrera</th><th>Tipo</th><th>Tema</th><th>Duración</th><th>Responsable</th><th>Estado</th><th>Tiempo hasta el cierre</th></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td className="c-fecha muted">{fmtDate(a.fecha)}</td>
                  <td className="c-name" style={{ fontWeight: 600 }}>
                    <Link href={`/estudiantes/${a.studentRut}`} style={{ color: "inherit" }}>{a.studentNombre}</Link>
                  </td>
                  <td className="c-rut muted" style={{ whiteSpace: "nowrap" }}>{formatRut(a.studentRut)}</td>
                  <td className="c-carrera">
                    {a.carrera}
                    {a.area && <div className="muted" style={{ fontSize: 11.5 }}>{a.area}</div>}
                  </td>
                  <td className="c-tipo" data-label="Tipo">{a.tipo}</td>
                  <td className="c-tema" data-label="Tema">{a.tema}</td>
                  <td className="c-dur muted" data-label="Duración">{a.duracionSeg != null ? fmtSegundos(a.duracionSeg) : `${a.duracionMin} min`}</td>
                  <td className="c-resp muted" data-label="Responsable">{a.responsable}</td>
                  <td className="c-estado"><EstadoBadge estado={a.estado} /></td>
                  <td className="c-cierre muted" data-label="Hasta el cierre" style={{ whiteSpace: "nowrap" }}>{a.estado === "cerrado" ? fmtSegundos(a.tiempoCierreSeg) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
