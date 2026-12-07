import Link from "next/link";
import type { Bitacora, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmtDate, fmtDateTime } from "@/components/ui";
import { bitacoraTipoLabel } from "@/lib/bitacora";
import { dayKeyChile, startOfDayChile, startOfNextDayChile } from "@/lib/dates";
import { formatRut } from "@/lib/rut";
import { soloCoordinadores, AUDIT_VISTAS } from "@/lib/auditoria";
import { isAdminUser } from "@/lib/auth";

const POR_PAGINA = 40;
const BASE = "/alertas";

export type AuditSP = { vista?: string; coordinador?: string; q?: string; desde?: string; hasta?: string; pagina?: string };

/**
 * Alertas del administrador como bitácora de auditoría: qué modificaron los coordinadores, quién, cuándo y con qué detalle.
 * Componente de servidor (lee la tabla Bitacora directamente).
 */
export default async function AuditFeed({ searchParams }: { searchParams: AuditSP }) {
  const vista = searchParams.vista && searchParams.vista in AUDIT_VISTAS ? searchParams.vista : "";
  const coordinador = (searchParams.coordinador ?? "").trim().toLowerCase();
  const q = (searchParams.q ?? "").trim();
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.desde ?? "") ? searchParams.desde! : "";
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.hasta ?? "") ? searchParams.hasta! : "";
  const pagina = Math.max(1, Number.parseInt(searchParams.pagina ?? "1", 10) || 1);

  const and: Prisma.BitacoraWhereInput[] = [await soloCoordinadores()];
  if (AUDIT_VISTAS[vista].length) and.push({ tipo: { in: AUDIT_VISTAS[vista] } });
  if (coordinador) and.push({ actorEmail: { equals: coordinador, mode: "insensitive" } });
  const ini = desde ? startOfDayChile(desde) : null;
  const fin = hasta ? startOfNextDayChile(hasta) : null;
  if (ini || fin) and.push({ createdAt: { ...(ini ? { gte: ini } : {}), ...(fin ? { lt: fin } : {}) } });
  if (q) {
    and.push({
      OR: [
        { titulo: { contains: q, mode: "insensitive" } },
        { detalle: { contains: q, mode: "insensitive" } },
        { actorNombre: { contains: q, mode: "insensitive" } },
        { studentNombre: { contains: q, mode: "insensitive" } },
        { studentRut: { contains: q.replace(/[.\s]/g, "").toUpperCase() } },
      ],
    });
  }
  const where: Prisma.BitacoraWhereInput = { AND: and };

  let entradas: Bitacora[] = [];
  let total = 0;
  let falla = false;
  let coordinadores: { nombre: string; email: string }[] = [];
  try {
    [total, entradas, coordinadores] = await Promise.all([
      prisma.bitacora.count({ where }),
      prisma.bitacora.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA }),
      prisma.user.findMany({ where: { habilitado: true }, select: { nombre: true, email: true, esAdmin: true }, orderBy: { nombre: "asc" } }).then((us) => us.filter((u) => !isAdminUser(u)).map(({ nombre, email }) => ({ nombre, email }))),
    ]);
  } catch (e) {
    console.error("No se pudo leer la bitácora de auditoría", e);
    falla = true;
  }

  // Solo se enlaza la ficha de los estudiantes que siguen activos.
  const ruts = [...new Set(entradas.map((e) => e.studentRut).filter((r): r is string => !!r))];
  const activos = new Set(ruts.length ? (await prisma.student.findMany({ where: { rut: { in: ruts }, deletedAt: null }, select: { rut: true } })).map((s) => s.rut) : []);

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const hayFiltros = !!(q || desde || hasta || coordinador);
  const href = (extra: Partial<AuditSP>) => {
    const p = new URLSearchParams();
    const todo: AuditSP = { vista, coordinador, q, desde, hasta, ...extra };
    for (const [k, v] of Object.entries(todo)) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `${BASE}?${s}` : BASE;
  };

  const dias: { dia: string; items: Bitacora[] }[] = [];
  for (const e of entradas) {
    const dia = dayKeyChile(e.createdAt);
    const ult = dias[dias.length - 1];
    if (ult && ult.dia === dia) ult.items.push(e);
    else dias.push({ dia, items: [e] });
  }

  return (
    <>
      <form method="get" className="card card-pad" style={{ marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }} data-tour="alertas-filtros">
        {vista && <input type="hidden" name="vista" value={vista} />}
        <div className="field" style={{ margin: 0 }}>
          <label>Coordinador</label>
          <select name="coordinador" defaultValue={coordinador}>
            <option value="">Todos los coordinadores</option>
            {coordinadores.map((u) => <option key={u.email} value={u.email}>{u.nombre}</option>)}
          </select>
        </div>
        <div className="field" style={{ margin: 0, flex: "1 1 200px" }}>
          <label>Buscar</label>
          <input type="search" name="q" defaultValue={q} placeholder="RUT, estudiante, texto…" />
        </div>
        <div className="field" style={{ margin: 0 }}><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
        <div className="field" style={{ margin: 0 }}><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="submit" className="btn btn-primary">Filtrar</button>
          {hayFiltros && <Link href={href({ coordinador: "", q: "", desde: "", hasta: "", pagina: "" })} className="btn">Limpiar</Link>}
        </div>
      </form>

      {falla && (
        <div className="notice notice-err">
          No se pudo leer la bitácora. Si acabas de actualizar la página, ejecuta <code>npx prisma db push</code>.
        </div>
      )}

      <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
        {total} modificación{total === 1 ? "" : "es"} de coordinadores{hayFiltros ? " con estos filtros" : ""}
        {paginas > 1 ? ` · página ${pagina} de ${paginas}` : ""}
      </div>

      {!falla && entradas.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            {hayFiltros ? "Ninguna modificación coincide con los filtros." : "Todavía no hay modificaciones de coordinadores. Aquí aparecerá cada atención, estudiante o importación que registren o cambien."}
          </div>
        </div>
      ) : (
        dias.map((d) => (
          <div key={d.dia} style={{ marginBottom: 18 }}>
            <div style={{ fontFamily: "Lexend", fontWeight: 600, fontSize: 13, color: "var(--ink-soft)", marginBottom: 8 }}>{fmtDate(d.dia)}</div>
            <div className="timeline">
              {d.items.map((e, i) => (
                <div className="tl-item" key={e.id}>
                  <div className="tl-dot-wrap">
                    <div className="tl-dot" />
                    {i < d.items.length - 1 && <div className="tl-line" />}
                  </div>
                  <div className="tl-card">
                    <div className="tl-head">
                      <b>{e.titulo}</b>
                      <span style={{ display: "inline-flex", gap: 6 }}>
                        <span className="badge">{bitacoraTipoLabel(e.tipo)}</span>
                        <span className="badge">{e.accion}</span>
                      </span>
                    </div>
                    <div className="tl-meta">
                      {fmtDateTime(e.createdAt)} · <b>{e.actorNombre}</b> ({e.actorEmail})
                      {e.studentRut && (
                        <>
                          {" · "}
                          {activos.has(e.studentRut) ? <Link href={`/estudiantes/${e.studentRut}`}>RUT {formatRut(e.studentRut)}</Link> : <span>RUT {formatRut(e.studentRut)}</span>}
                        </>
                      )}
                    </div>
                    {e.detalle && <div style={{ fontSize: 12.5, marginTop: 5, whiteSpace: "pre-wrap" }}>{e.detalle}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {paginas > 1 && (
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
          {pagina > 1 ? <Link href={href({ pagina: String(pagina - 1) })} className="btn">← Anterior</Link> : <span />}
          {pagina < paginas ? <Link href={href({ pagina: String(pagina + 1) })} className="btn">Siguiente →</Link> : <span />}
        </div>
      )}
    </>
  );
}
