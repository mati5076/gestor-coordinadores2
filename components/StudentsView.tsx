"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { RiskChip, initials, fmtDate } from "@/components/ui";
import StudentFormModal from "@/components/StudentFormModal";
import DeleteStudentButton from "@/components/DeleteStudentButton";
import StudentExport, { StudentRow } from "@/components/StudentExport";
import { formatRut, rutMatchesQuery } from "@/lib/rut";
import { MODALIDADES, RiskLevel, asistenciaEstado, asistenciaMinimaDe, fmtPct } from "@/lib/logic";

type RiesgoFilter = "todos" | RiskLevel;
type AsistenciaFilter = "todas" | "critica" | "baja" | "normal";
type ModalidadFilter = "todas" | string;

// Sin tildes y en minúsculas, para que "sepulveda" encuentre "Sepúlveda"
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
  </svg>
);

const MAX_MATERIAS_VISIBLES = 3;
// Filas por página: dibujar a todos los estudiantes a la vez es lo que más pesa en esta pantalla.
const POR_PAGINA = 50;

/** Materias del estudiante con su asistencia (en rojo/ámbar si está bajo el mínimo). Muestra 3 y "+N más". */
function MateriasCell({ materias }: { materias: StudentRow["materias"] }) {
  if (materias.length === 0) return <span className="muted">Sin materias</span>;
  const visibles = materias.slice(0, MAX_MATERIAS_VISIBLES);
  const resto = materias.slice(MAX_MATERIAS_VISIBLES);
  return (
    <div className="materia-list" title={materias.map((m) => m.nombre).join("\n")}>
      {visibles.map((m, i) => {
        const est = asistenciaEstado(m);
        return (
          <div className="m-line" key={m.id ?? i}>
            <span className="m-name">{m.nombre}</span>
            {est === "na" ? (
              m.modalidad === "online"
                ? <span className="muted" style={{ fontSize: 11.5 }}>sin asistencia</span>
                : <span>{fmtPct(m.asistencia)} <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>/ sin mínimo</span></span>
            ) : (
              <span style={{ fontWeight: 600, color: est === "critica" ? "var(--rojo)" : est === "baja" ? "var(--amarillo)" : undefined }}>
                {fmtPct(m.asistencia)} <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>/ mín. {asistenciaMinimaDe(m)}%</span>
              </span>
            )}
          </div>
        );
      })}
      {resto.length > 0 && (
        <span className="muted" style={{ fontSize: 11.5 }}>
          +{resto.length} más{resto.some((m) => ["critica", "baja"].includes(asistenciaEstado(m))) ? " (con asistencia baja)" : ""}
        </span>
      )}
    </div>
  );
}

export default function StudentsView({ students, carreras: carrerasEditables, canDelete = true, canExport = true }: {
  students: StudentRow[]; carreras: string[];
  /** Permisos que da el administrador (el servidor los vuelve a validar al eliminar). */
  canDelete?: boolean; canExport?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [riesgo, setRiesgo] = useState<RiesgoFilter>("todos");
  const [carrera, setCarrera] = useState("todas");
  const [asistencia, setAsistencia] = useState<AsistenciaFilter>("todas");
  const [rendimiento, setRendimiento] = useState("todos");
  const [abandono, setAbandono] = useState("todos");
  const [modalidad, setModalidad] = useState<ModalidadFilter>("todas");
  // Al cambiar la búsqueda o un filtro se vuelve a la primera página.
  const filtros = JSON.stringify([query, riesgo, carrera, asistencia, modalidad, rendimiento, abandono]);
  const [pag, setPag] = useState({ filtros: "", n: 0 });

  const carreras = useMemo(() => [...new Set(students.map((s) => s.carrera))].sort((a, b) => a.localeCompare(b)), [students]);

  const hayFiltros = query.trim() !== "" || riesgo !== "todos" || carrera !== "todas" || asistencia !== "todas" || modalidad !== "todas" || rendimiento !== "todos" || abandono !== "todos";
  function limpiar() {
    setQuery(""); setRiesgo("todos"); setCarrera("todas"); setAsistencia("todas"); setModalidad("todas"); setRendimiento("todos"); setAbandono("todos");
  }

  // `ignorarRiesgo` sirve para contar cuántos hay en cada nivel respetando el resto de filtros
  const coincide = (s: StudentRow, ignorarRiesgo: boolean) => {
    if (!ignorarRiesgo && riesgo !== "todos" && s.riesgo !== riesgo) return false;
    if (carrera !== "todas" && s.carrera !== carrera) return false;
    // Los filtros de materia se cumplen si ALGUNA de las materias del estudiante coincide.
    if (rendimiento !== "todos" && !s.materias.some((m) => m.rendimiento === rendimiento)) return false;
    if (abandono === "si" && !s.abandono) return false;
    if (abandono === "no" && s.abandono) return false;
    if (modalidad !== "todas" && !s.materias.some((m) => (m.modalidad ?? "sin") === modalidad)) return false;
    // La asistencia se compara contra el mínimo de cada materia (las online no tienen asistencia)
    if (asistencia !== "todas" && !s.materias.some((m) => asistenciaEstado(m) === asistencia)) return false;
    const q = norm(query.trim());
    if (q && !rutMatchesQuery(s.rut, q) && ![s.nombre, s.rut, formatRut(s.rut), s.matricula, s.carrera, s.email, ...s.materias.map((m) => m.nombre)].some((v) => norm(v).includes(q))) return false;
    return true;
  };

  const list = useMemo(
    () => students.filter((s) => coincide(s, false)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, query, riesgo, carrera, asistencia, modalidad, rendimiento, abandono]
  );
  const paginas = Math.max(1, Math.ceil(list.length / POR_PAGINA));
  const pagina = pag.filtros === filtros ? Math.min(pag.n, paginas - 1) : 0;
  const irA = (n: number) => setPag({ filtros, n });

  const counts = useMemo(() => {
    const base = students.filter((s) => coincide(s, true));
    return {
      todos: base.length,
      verde: base.filter((s) => s.riesgo === "verde").length,
      amarillo: base.filter((s) => s.riesgo === "amarillo").length,
      rojo: base.filter((s) => s.riesgo === "rojo").length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, query, carrera, asistencia, modalidad, rendimiento, abandono]);

  const PILLS: { key: RiesgoFilter; label: string; cls: string }[] = [
    { key: "todos", label: "Todos", cls: "f-todas" },
    { key: "verde", label: "Sin riesgo", cls: "f-verde" },
    { key: "amarillo", label: "Riesgo medio", cls: "f-amarillo" },
    { key: "rojo", label: "Riesgo alto", cls: "f-rojo" },
  ];

  return (
    <>
      <div className="toolbar" data-tour="est-filtros">
        <div className="pillbar" role="tablist" aria-label="Filtrar estudiantes por nivel de riesgo">
          {PILLS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="tab"
              aria-selected={riesgo === p.key}
              className={`filter-pill ${p.cls} ${riesgo === p.key ? "active" : ""}`}
              onClick={() => setRiesgo(p.key)}
            >
              {p.key !== "todos" && <span className="pdot" />}
              {p.label}
              <span className="pcount">{counts[p.key]}</span>
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <label className="search-box">
            <SearchIcon />
            <input type="search" placeholder="Buscar nombre, RUT, matrícula, carrera, materia…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar estudiantes" />
          </label>
          {canExport && <StudentExport students={list} />}
        </div>
      </div>

      <div className="filters-row">
        <select className="select-sm" value={carrera} onChange={(e) => setCarrera(e.target.value)} aria-label="Filtrar por carrera">
          <option value="todas">Todas las carreras</option>
          {carreras.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="select-sm" value={asistencia} onChange={(e) => setAsistencia(e.target.value as AsistenciaFilter)} aria-label="Filtrar por asistencia">
          <option value="todas">Toda asistencia</option>
          <option value="critica">Crítica (alguna materia bajo el mínimo)</option>
          <option value="baja">Baja (a menos de 10 puntos del mínimo)</option>
          <option value="normal">Normal</option>
        </select>
        <select className="select-sm" value={modalidad} onChange={(e) => setModalidad(e.target.value)} aria-label="Filtrar por tipo de materia">
          <option value="todas">Todo tipo de materia</option>
          {MODALIDADES.filter((m) => m.value !== "otra").map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          <option value="otra">Otra (personalizada)</option>
          <option value="sin">Sin definir</option>
        </select>
        <select className="select-sm" value={rendimiento} onChange={(e) => setRendimiento(e.target.value)} aria-label="Filtrar por rendimiento">
          <option value="todos">Todo rendimiento</option>
          <option value="alto">Rendimiento alto</option>
          <option value="medio">Rendimiento medio</option>
          <option value="bajo">Rendimiento bajo</option>
        </select>
        <select className="select-sm" value={abandono} onChange={(e) => setAbandono(e.target.value)} aria-label="Filtrar por abandono">
          <option value="todos">Con y sin abandono</option>
          <option value="no">Sin abandono</option>
          <option value="si">Con abandono</option>
        </select>
        {hayFiltros && <button type="button" className="btn btn-sm" onClick={limpiar}>Limpiar filtros</button>}
        <span className="muted" style={{ fontSize: 12.5, marginLeft: "auto" }}>
          {list.length} de {students.length} estudiante{students.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="card" data-tour="est-tabla">
        {students.length === 0 ? (
          <div className="empty-state">Aún no hay estudiantes registrados. Agrega el primero con el botón de arriba o impórtalos desde un CSV.</div>
        ) : list.length === 0 ? (
          <div className="empty-state">
            Ningún estudiante coincide con la búsqueda o los filtros.{" "}
            <button type="button" className="btn btn-sm" onClick={limpiar} style={{ marginLeft: 6 }}>Limpiar filtros</button>
          </div>
        ) : (
          <table>
            <thead>
              <tr><th>Estudiante</th><th>Carrera</th><th>Materias</th><th>Riesgo</th><th>Atenciones</th><th>Última atención</th><th></th></tr>
            </thead>
            <tbody>
              {list.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((s) => (
                <tr key={s.rut}>
                  <td>
                    <Link href={`/estudiantes/${s.rut}`} className="stu-name-cell">
                      <div className="avatar">{initials(s.nombre)}</div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{s.nombre}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>RUT {formatRut(s.rut)} · Mat. {s.matricula}</div>
                      </div>
                    </Link>
                  </td>
                  <td>{s.carrera}</td>
                  <td><MateriasCell materias={s.materias} /></td>
                  <td><RiskChip level={s.riesgo} /></td>
                  <td>{s.nAtenciones}</td>
                  <td className="muted">{s.ultimaAtencion ? fmtDate(s.ultimaAtencion) : "—"}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <StudentFormModal existing={s} carreras={carrerasEditables} canDelete={canDelete} trigger={<button className="btn btn-sm">Editar</button>} />{" "}
                    {canDelete && <><DeleteStudentButton rut={s.rut} nombre={s.nombre} />{" "}</>}
                    <Link href={`/estudiantes/${s.rut}`} className="muted">Ver ficha →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {paginas > 1 && (
        <nav aria-label="Páginas de estudiantes" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "flex-end", marginTop: 12 }}>
          <button type="button" className="btn btn-sm" disabled={pagina === 0} onClick={() => irA(pagina - 1)}>← Anterior</button>
          <span className="muted" style={{ fontSize: 12.5 }}>Página {pagina + 1} de {paginas}</span>
          <button type="button" className="btn btn-sm" disabled={pagina >= paginas - 1} onClick={() => irA(pagina + 1)}>Siguiente →</button>
        </nav>
      )}
    </>
  );
}
