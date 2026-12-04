import Link from "next/link";
import { redirect } from "next/navigation";
import type { Bitacora, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/session";
import { Topbar, fmtDate, fmtDateTime } from "@/components/ui";
import BitacoraObservacionForm from "@/components/BitacoraObservacionForm";
import { BITACORA_TIPOS, bitacoraTipoLabel } from "@/lib/bitacora";
import { dayKeyChile, startOfDayChile, startOfNextDayChile } from "@/lib/dates";
import { formatRut } from "@/lib/rut";
import SegmentPicker, { type PickerItem } from "@/components/SegmentPicker";
import SegmentCrumbs from "@/components/SegmentCrumbs";
import { pl } from "@/lib/segmentos";

export const dynamic = "force-dynamic";

const POR_PAGINA = 50;

type SP = { q?: string; tipo?: string; desde?: string; hasta?: string; orden?: string; pagina?: string; vista?: string; actor?: string; accion?: string };
const BASE = "/admin/bitacora";

export default async function BitacoraPage({ searchParams }: { searchParams: SP }) {
  if (!(await getAdminSession())) redirect("/");

  const q = (searchParams.q ?? "").trim();
  const tipo = BITACORA_TIPOS.some((t) => t.value === searchParams.tipo) ? searchParams.tipo! : "";
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.desde ?? "") ? searchParams.desde! : "";
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.hasta ?? "") ? searchParams.hasta! : "";
  const orden: "asc" | "desc" = searchParams.orden === "asc" ? "asc" : "desc";
  // Opciones del menú lateral: "" (actividad reciente) | usuarios (por coordinador) | acciones (por tipo de acción)
  const vista = searchParams.vista === "usuarios" || searchParams.vista === "acciones" ? searchParams.vista : "";
  const actor = vista === "usuarios" ? (searchParams.actor ?? "").trim().toLowerCase() : "";
  const accion = vista === "acciones" ? (searchParams.accion ?? "").trim() : "";
  const pagina = Math.max(1, Number.parseInt(searchParams.pagina ?? "1", 10) || 1);

  // Búsqueda de texto: título, detalle, personas y RUT (con o sin puntos y guion).
  const where: Prisma.BitacoraWhereInput = {};
  if (tipo) where.tipo = tipo;
  if (actor) where.actorEmail = { equals: actor, mode: "insensitive" };
  if (accion) where.accion = accion;
  const ini = desde ? startOfDayChile(desde) : null;
  const fin = hasta ? startOfNextDayChile(hasta) : null;
  if (ini || fin) where.createdAt = { ...(ini ? { gte: ini } : {}), ...(fin ? { lt: fin } : {}) };
  if (q) {
    const sinPuntos = q.replace(/[.\s]/g, "").toUpperCase();
    const compacto = sinPuntos.replace(/-/g, "");
    const or: Prisma.BitacoraWhereInput[] = [
      { titulo: { contains: q, mode: "insensitive" } },
      { detalle: { contains: q, mode: "insensitive" } },
      { actorNombre: { contains: q, mode: "insensitive" } },
      { actorEmail: { contains: q, mode: "insensitive" } },
      { studentNombre: { contains: q, mode: "insensitive" } },
    ];
    if (/^\d[\d-]*K?$/.test(sinPuntos)) {
      or.push({ studentRut: { contains: sinPuntos } });
      // "123456785" (sin guion) → "12345678-5"
      if (!sinPuntos.includes("-") && compacto.length >= 2) or.push({ studentRut: { contains: `${compacto.slice(0, -1)}-${compacto.slice(-1)}` } });
    }
    where.OR = or;
  }

  const href = (extra: Partial<SP>) => {
    const p = new URLSearchParams();
    const todo: SP = { vista, actor, accion, q, tipo, desde, hasta, orden: orden === "asc" ? "asc" : "", ...extra };
    for (const [k, v] of Object.entries(todo)) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `${BASE}?${s}` : BASE;
  };

  // Selectores de la vista por usuario / por acción (solo cuando todavía no se eligió uno)
  let picker: React.ReactNode = null;
  if ((vista === "usuarios" && !actor) || (vista === "acciones" && !accion)) {
    try {
      if (vista === "usuarios") {
        const g = await prisma.bitacora.groupBy({ by: ["actorEmail", "actorNombre"], _count: { _all: true }, _max: { createdAt: true } });
        const porEmail = new Map<string, { nombre: string; n: number; ult: Date | null }>();
        for (const r of g) {
          const k = r.actorEmail.toLowerCase();
          const prev = porEmail.get(k);
          const ult = r._max.createdAt;
          porEmail.set(k, { nombre: prev?.nombre ?? r.actorNombre, n: (prev?.n ?? 0) + r._count._all, ult: prev?.ult && ult ? (prev.ult > ult ? prev.ult : ult) : prev?.ult ?? ult });
        }
        const items: PickerItem[] = [...porEmail.entries()].sort((a, b) => b[1].n - a[1].n).map(([email, v]) => ({
          key: email, label: v.nombre, sub: email + (v.ult ? ` · última: ${fmtDateTime(v.ult)}` : ""),
          count: v.n, countText: pl(v.n, "registro", "registros"), href: href({ vista: "usuarios", actor: email, q: "", tipo: "", pagina: "" }),
        }));
        picker = <SegmentPicker title="Elige un usuario" subtitle="Verás todo lo que registró esa persona en la página." items={items} searchable emptyText="Todavía no hay actividad registrada." />;
      } else {
        const g = await prisma.bitacora.groupBy({ by: ["accion"], _count: { _all: true } });
        const items: PickerItem[] = g.sort((a, b) => b._count._all - a._count._all).map((r) => ({
          key: r.accion, label: r.accion.charAt(0).toUpperCase() + r.accion.slice(1),
          count: r._count._all, countText: pl(r._count._all, "registro", "registros"), href: href({ vista: "acciones", accion: r.accion, q: "", tipo: "", pagina: "" }),
        }));
        picker = <SegmentPicker title="Elige una acción" subtitle="Por ejemplo: todo lo que se creó, actualizó o eliminó." items={items} emptyText="Todavía no hay actividad registrada." />;
      }
    } catch (e) {
      console.error("No se pudo leer la bitácora", e);
      picker = <div className="notice notice-err">No se pudo leer la bitácora. Si acabas de actualizar la página, ejecuta <code>npx prisma db push</code>.</div>;
    }
  }

  let entradas: Bitacora[] = [];
  let total = 0;
  let falla = false;
  try {
    [total, entradas] = await Promise.all([
      prisma.bitacora.count({ where }),
      prisma.bitacora.findMany({ where, orderBy: [{ createdAt: orden }, { id: orden }], skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA }),
    ]);
  } catch (e) {
    console.error("No se pudo leer la bitácora", e);
    falla = true;
  }

  // Solo se enlaza la ficha de los estudiantes que siguen activos (los eliminados darían 404).
  const ruts = [...new Set(entradas.map((e) => e.studentRut).filter((r): r is string => !!r))];
  const existentes = new Set(ruts.length ? (await prisma.student.findMany({ where: { rut: { in: ruts }, deletedAt: null }, select: { rut: true } })).map((s) => s.rut) : []);

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const hayFiltros = !!(q || tipo || desde || hasta || orden === "asc" || actor || accion);

  // Agrupa por día (hora de Chile) conservando el orden elegido.
  const dias: { dia: string; items: typeof entradas }[] = [];
  for (const e of entradas) {
    const dia = dayKeyChile(e.createdAt);
    const ult = dias[dias.length - 1];
    if (ult && ult.dia === dia) ult.items.push(e);
    else dias.push({ dia, items: [e] });
  }

  return (
    <>
      <Topbar
        title="Bitácora"
        subtitle="Registro cronológico de las actividades, observaciones y procesos de la página."
        action={<BitacoraObservacionForm />}
      />
      <div className="content content-wide">
        {picker}
        {!picker && vista === "usuarios" && actor && (
          <SegmentCrumbs trail={[{ label: "Usuarios", href: `${BASE}?vista=usuarios` }, { label: entradas[0]?.actorNombre ? `${entradas[0].actorNombre} (${actor})` : actor }]} />
        )}
        {!picker && vista === "acciones" && accion && (
          <SegmentCrumbs trail={[{ label: "Acciones", href: `${BASE}?vista=acciones` }, { label: accion.charAt(0).toUpperCase() + accion.slice(1) }]} />
        )}
        {!picker && <>
        <form method="get" className="card card-pad" style={{ marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          {vista && <input type="hidden" name="vista" value={vista} />}
          {actor && <input type="hidden" name="actor" value={actor} />}
          {accion && <input type="hidden" name="accion" value={accion} />}
          <div className="field" style={{ margin: 0, flex: "1 1 220px" }}>
            <label>Buscar</label>
            <input type="search" name="q" defaultValue={q} placeholder="RUT, estudiante, coordinador, texto…" />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Tipo</label>
            <select name="tipo" defaultValue={tipo}>
              <option value="">Todos</option>
              {BITACORA_TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Desde</label>
            <input type="date" name="desde" defaultValue={desde} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Hasta</label>
            <input type="date" name="hasta" defaultValue={hasta} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Orden</label>
            <select name="orden" defaultValue={orden}>
              <option value="desc">Más recientes primero</option>
              <option value="asc">Más antiguos primero</option>
            </select>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" className="btn btn-primary">Filtrar</button>
            {hayFiltros && <Link href={href({ q: "", tipo: "", desde: "", hasta: "", orden: "", pagina: "" })} className="btn">Limpiar</Link>}
          </div>
        </form>

        {falla && (
          <div className="notice notice-err">
            No se pudo leer la bitácora. Si acabas de actualizar la página, ejecuta <code>npx prisma db push</code> para crear la tabla <code>Bitacora</code>.
          </div>
        )}

        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
          {total} registro{total === 1 ? "" : "s"}{hayFiltros ? " con estos filtros" : ""}
          {paginas > 1 ? ` · página ${pagina} de ${paginas}` : ""}
        </div>

        {!falla && entradas.length === 0 ? (
          <div className="card"><div className="empty-state">{hayFiltros ? "Ningún registro coincide con los filtros." : "Todavía no hay actividad registrada. Aquí aparecerán las atenciones nuevas, los estudiantes agregados y los cambios importantes."}</div></div>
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
                        <span className="badge">{bitacoraTipoLabel(e.tipo)}</span>
                      </div>
                      <div className="tl-meta">
                        {fmtDateTime(e.createdAt)} · {e.actorNombre} ({e.actorEmail}) {e.accion}
                        {e.studentRut && (
                          <>
                            {" · "}
                            {existentes.has(e.studentRut)
                              ? <Link href={`/estudiantes/${e.studentRut}`}>RUT {formatRut(e.studentRut)}</Link>
                              : <span>RUT {formatRut(e.studentRut)}</span>}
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
        </>}
      </div>
    </>
  );
}
