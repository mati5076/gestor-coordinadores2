"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatRut, rutMatchesQuery } from "@/lib/rut";

export type StudentOpt = { rut: string; nombre: string; matricula: string; carrera: string; email?: string | null };

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const MAX_VISIBLES = 80;

/**
 * Lista desplegable de estudiantes con el filtro DENTRO del propio menú: al abrirla, lo primero
 * que aparece es la caja de búsqueda y debajo las opciones. Filtra por nombre, RUT (con o sin puntos
 * y guion), correo y carrera (también por matrícula). Se maneja con teclado (↑ ↓ Enter Esc).
 * Envía el RUT elegido en un campo oculto con el nombre `name`.
 */
export default function StudentPicker({
  students, value, onChange, name = "studentRut", disabled = false, placeholder = "Selecciona un estudiante",
}: {
  students: StudentOpt[]; value: string; onChange: (rut: string) => void; name?: string; disabled?: boolean; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = students.find((s) => s.rut === value);

  const filtrados = useMemo(() => {
    const t = sinTildes(q.trim());
    if (!t) return students;
    return students.filter((s) =>
      rutMatchesQuery(s.rut, t) ||
      sinTildes(`${s.nombre} ${s.email ?? ""} ${s.carrera} ${s.matricula} ${formatRut(s.rut)}`).includes(t)
    );
  }, [students, q]);
  const visibles = filtrados.slice(0, MAX_VISIBLES);

  // Cierra al hacer clic fuera.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => { setActive(0); }, [q, open]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function elegir(rut: string) {
    onChange(rut);
    setOpen(false);
    setQ("");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, visibles.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (visibles[active]) elegir(visibles[active].rut); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === "Tab") setOpen(false);
  }

  return (
    <div className="sp-wrap" ref={wrapRef}>
      <input type="hidden" name={name} value={value} />
      <button
        type="button" className={`sp-trigger ${open ? "open" : ""}`} disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) { e.preventDefault(); setOpen(true); } }}
      >
        {selected ? (
          <span className="sp-value"><b>{selected.nombre}</b><small>{formatRut(selected.rut)} · {selected.carrera}</small></span>
        ) : (
          <span className="sp-placeholder">{placeholder}</span>
        )}
        <svg className="sp-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </button>

      {open && (
        <div className="sp-pop" onKeyDown={onKeyDown}>
          <div className="sp-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input
              ref={inputRef} type="text" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
              placeholder="Filtrar por nombre, RUT, correo o carrera…" aria-label="Filtrar estudiantes"
            />
          </div>
          <ul className="sp-list" role="listbox" ref={listRef}>
            {visibles.length === 0 && <li className="sp-empty">Ningún estudiante coincide con «{q}».</li>}
            {visibles.map((s, i) => (
              <li
                key={s.rut} data-i={i} role="option" aria-selected={s.rut === value}
                className={`sp-item ${i === active ? "active" : ""} ${s.rut === value ? "selected" : ""}`}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(s.rut)}
              >
                <b>{s.nombre}</b>
                <small>{formatRut(s.rut)} · {s.carrera}{s.email ? ` · ${s.email}` : ""}</small>
              </li>
            ))}
            {filtrados.length > visibles.length && (
              <li className="sp-more">Mostrando {visibles.length} de {filtrados.length}. Sigue escribiendo para acotar.</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
