import { prisma } from "@/lib/prisma";
import { requireScope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { toAtencionDTO } from "@/lib/data";
import { Topbar } from "@/components/ui";
import AtencionFormModal from "@/components/AtencionFormModal";
import AtencionesView, { type AtencionListRow } from "@/components/AtencionesView";
import SegmentPicker, { type PickerItem } from "@/components/SegmentPicker";
import SegmentCrumbs from "@/components/SegmentCrumbs";
import HrefSelect from "@/components/HrefSelect";
import RestoreButton from "@/components/RestoreButton";
import { EstadoBadge, fmtDate } from "@/components/ui";
import { fmtDateTime } from "@/lib/dates";
import { fmtSegundos } from "@/lib/duration";
import { buildHref } from "@/lib/nav";
import { formatRut } from "@/lib/rut";
import { SIN_AREA, carrerasConArea, completarCatalogo, agruparPorArea, areaResolver, contar, pl } from "@/lib/segmentos";

export const dynamic = "force-dynamic";

type SP = { vista?: string; area?: string; carrera?: string; estudiante?: string; estado?: string };
const BASE = "/atenciones";
const VISTAS = ["area", "carrera", "estudiante", "estado", "eliminadas"];
const ESTADOS = [
  { value: "abierto", label: "Abiertas" },
  { value: "seguimiento", label: "En seguimiento" },
  { value: "cerrado", label: "Cerradas" },
];

export default async function AtencionesPage({ searchParams }: { searchParams: SP }) {
  const scope = await requireScope();

  // ── Vista «Eliminadas»: casos eliminados por separado (el estudiante sigue activo), para restaurarlos ──
  // Los casos eliminados junto con un estudiante vuelven al restaurar al estudiante (Estudiantes → Eliminados).
  if (searchParams.vista === "eliminadas") {
    if (!scope.permisos.eliminar) {
      return (
        <>
          <Topbar title="Atenciones eliminadas" subtitle="Restauración de casos eliminados." />
          <div className="content"><div className="notice notice-warn">No tienes permiso para ver ni restaurar casos eliminados. Pídeselo al administrador.</div></div>
        </>
      );
    }
    const eliminadas = await prisma.atencion.findMany({
      where: scope.atencionEliminadasWhere,
      orderBy: { deletedAt: "desc" },
      include: { student: { select: { nombre: true, carrera: true } } },
    });
    return (
      <>
        <Topbar title="Atenciones eliminadas" subtitle="Casos eliminados por separado. Si se eliminó al estudiante completo, restáuralo desde Estudiantes → Eliminados." />
        <div className="content">
          <div className="card" style={{ overflowX: "auto" }}>
            {eliminadas.length === 0 ? (
              <div className="empty-state">No hay atenciones eliminadas{scope.isAdmin ? "" : " en tus carreras"}.</div>
            ) : (
              <table>
                <thead><tr><th>Eliminada</th><th>Estudiante</th><th>Fecha</th><th>Tipo</th><th>Tema</th><th>Responsable</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {eliminadas.map((a) => (
                    <tr key={a.id}>
                      <td className="muted">{fmtDateTime(a.deletedAt)}{a.deletedBy && <div style={{ fontSize: 11.5 }}>por {a.deletedBy}</div>}</td>
                      <td style={{ fontWeight: 600 }}>{a.student.nombre}<div className="muted" style={{ fontWeight: 400, fontSize: 11.5 }}>{formatRut(a.studentRut)} · {a.student.carrera}</div></td>
                      <td className="muted">{fmtDate(a.fecha.toISOString())}</td>
                      <td>{a.tipo}</td>
                      <td>{a.tema}</td>
                      <td className="muted">{a.responsable}</td>
                      <td><EstadoBadge estado={a.estado} />{a.estado === "cerrado" && a.tiempoCierreSeg != null && <div className="muted" style={{ fontSize: 11.5 }}>⏱ {fmtSegundos(a.tiempoCierreSeg)}</div>}</td>
                      <td style={{ textAlign: "right" }}><RestoreButton kind="atencion" id={a.id} label={`«${a.tema}»`} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </>
    );
  }

  const [studentsRaw, atencionesRaw, coordinadores, carrerasArea] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, orderBy: { nombre: "asc" }, select: { rut: true, nombre: true, matricula: true, carrera: true, email: true } }),
    prisma.atencion.findMany({ where: scope.atencionWhere, orderBy: { fecha: "desc" } }),
    coordinadoresDeAtencion(scope),
    carrerasConArea(scope),
  ]);
  const atenciones = atencionesRaw.map(toAtencionDTO);
  const porRut = new Map(studentsRaw.map((s) => [s.rut, s]));

  // Relaciones reales: Atencion.studentRut → Student.carrera → Carrera.area
  const catalogo = completarCatalogo(carrerasArea, studentsRaw.map((s) => s.carrera));
  const areaDe = areaResolver(catalogo);
  const areas = agruparPorArea(catalogo);

  const rows: (AtencionListRow & { areaKey: string })[] = atenciones.map((a) => {
    const s = porRut.get(a.studentRut);
    const area = s ? areaDe(s.carrera) : SIN_AREA;
    return {
      id: a.id, studentRut: a.studentRut, studentNombre: s?.nombre ?? "—", studentMatricula: s?.matricula ?? "",
      carrera: s?.carrera ?? "—", area: area === SIN_AREA ? "" : area, areaKey: area,
      fecha: a.fecha, tipo: a.tipo, tema: a.tema, duracionMin: a.duracionMin, duracionSeg: a.duracionSeg ?? null, tiempoCierreSeg: a.tiempoCierreSeg ?? null, responsable: a.responsable, estado: a.estado,
    };
  });
  const carreraDe = (r: { studentRut: string }) => porRut.get(r.studentRut)?.carrera ?? "";
  const nPorArea = contar(rows, (r) => r.areaKey);
  const nPorCarrera = contar(rows, (r) => carreraDe(r));
  const nPorEstudiante = contar(rows, (r) => r.studentRut);
  const nPorEstado = contar(rows, (r) => r.estado);

  // ── Selección actual (se validan contra los datos reales: un valor inventado en la URL se ignora) ──
  const vista = VISTAS.includes(searchParams.vista ?? "") ? searchParams.vista! : "";
  const areaSel = vista === "area" && areas.some((a) => a.area === searchParams.area) ? searchParams.area! : "";
  const carreraOk = catalogo.some((c) => c.nombre === searchParams.carrera) ? searchParams.carrera! : "";
  const carreraSel = vista === "carrera" ? carreraOk : vista === "area" && areaSel && areaDe(carreraOk) === areaSel ? carreraOk : "";
  const estadoSel = vista === "estado" && ESTADOS.some((e) => e.value === searchParams.estado) ? searchParams.estado! : "";

  let lista = rows;
  let picker: React.ReactNode = null;
  let crumbs: React.ReactNode = null;
  let refine: React.ReactNode = null;
  let subtitle = "Historial estructurado de cada atención realizada.";

  // Estudiantes del grupo elegido (para el desplegable "Estudiante")
  const estudiantesDelGrupo = (
    vista === "area" ? studentsRaw.filter((s) => areaDe(s.carrera) === areaSel && (!carreraSel || s.carrera === carreraSel))
    : vista === "carrera" ? studentsRaw.filter((s) => s.carrera === carreraSel)
    : []
  );
  // En "por estudiante" el estudiante es la selección principal; en área/carrera solo afina dentro del grupo elegido.
  const estudianteSel = vista === "estudiante" ? studentsRaw.find((s) => s.rut === searchParams.estudiante) : estudiantesDelGrupo.find((s) => s.rut === searchParams.estudiante);
  const hrefGrupo = (extra: Record<string, string | undefined> = {}) => buildHref(BASE, { vista, area: areaSel, carrera: carreraSel, ...extra });
  const estudianteSelect = estudiantesDelGrupo.length > 0 && (
    <HrefSelect
      label="Estudiante"
      current={estudianteSel?.rut ? hrefGrupo({ estudiante: estudianteSel.rut }) : hrefGrupo()}
      options={[
        { label: `Todos (${estudiantesDelGrupo.length})`, href: hrefGrupo() },
        ...estudiantesDelGrupo.map((s) => ({ label: `${s.nombre} · ${formatRut(s.rut)} (${nPorEstudiante.get(s.rut) ?? 0})`, href: hrefGrupo({ estudiante: s.rut }) })),
      ]}
    />
  );

  if (vista === "area") {
    subtitle = "Atenciones agrupadas por el área de la carrera del estudiante.";
    if (!areaSel) {
      const items: PickerItem[] = areas.map((a) => ({
        key: a.area, label: a.area, muted: a.area === SIN_AREA, sub: pl(a.carreras.length, "carrera", "carreras"),
        count: nPorArea.get(a.area) ?? 0, countText: pl(nPorArea.get(a.area) ?? 0, "atención", "atenciones"),
        href: buildHref(BASE, { vista: "area", area: a.area }),
      }));
      picker = <SegmentPicker title="Elige un área" subtitle="Verás las atenciones de los estudiantes de las carreras de esa área." items={items} emptyText="Todavía no hay carreras. El administrador las crea en Administración → Carreras." />;
      lista = [];
    } else {
      const delArea = areas.find((a) => a.area === areaSel)!.carreras;
      lista = rows.filter((r) => r.areaKey === areaSel && (!carreraSel || carreraDe(r) === carreraSel) && (!estudianteSel || r.studentRut === estudianteSel.rut));
      crumbs = (
        <SegmentCrumbs
          trail={[
            { label: "Áreas", href: buildHref(BASE, { vista: "area" }) },
            carreraSel || estudianteSel ? { label: areaSel, href: buildHref(BASE, { vista: "area", area: areaSel }) } : { label: areaSel },
            ...(carreraSel ? [estudianteSel ? { label: carreraSel, href: buildHref(BASE, { vista: "area", area: areaSel, carrera: carreraSel }) } : { label: carreraSel }] : []),
            ...(estudianteSel ? [{ label: estudianteSel.nombre }] : []),
          ]}
          chipsLabel="Carrera:"
          chips={[
            { label: "Todas las del área", href: buildHref(BASE, { vista: "area", area: areaSel }), active: !carreraSel, count: nPorArea.get(areaSel) ?? 0 },
            ...delArea.map((c) => ({ label: c, href: buildHref(BASE, { vista: "area", area: areaSel, carrera: c }), active: carreraSel === c, count: nPorCarrera.get(c) ?? 0 })),
          ]}
        />
      );
      refine = estudianteSelect;
    }
  } else if (vista === "carrera") {
    subtitle = "Atenciones agrupadas por la carrera del estudiante.";
    if (!carreraSel) {
      const items: PickerItem[] = [...catalogo].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((c) => ({
        key: c.nombre, label: c.nombre, sub: c.area === SIN_AREA ? undefined : c.area,
        count: nPorCarrera.get(c.nombre) ?? 0, countText: pl(nPorCarrera.get(c.nombre) ?? 0, "atención", "atenciones"),
        href: buildHref(BASE, { vista: "carrera", carrera: c.nombre }),
      }));
      picker = <SegmentPicker title="Elige una carrera" subtitle="Verás las atenciones de los estudiantes de esa carrera." items={items} searchable emptyText="Todavía no hay carreras." />;
      lista = [];
    } else {
      lista = rows.filter((r) => carreraDe(r) === carreraSel && (!estudianteSel || r.studentRut === estudianteSel.rut));
      crumbs = (
        <SegmentCrumbs
          trail={[
            { label: "Carreras", href: buildHref(BASE, { vista: "carrera" }) },
            estudianteSel ? { label: carreraSel, href: buildHref(BASE, { vista: "carrera", carrera: carreraSel }) } : { label: carreraSel },
            ...(estudianteSel ? [{ label: estudianteSel.nombre }] : []),
          ]}
        />
      );
      refine = estudianteSelect;
    }
  } else if (vista === "estudiante") {
    subtitle = "Atenciones de un estudiante en particular.";
    if (!estudianteSel) {
      const items: PickerItem[] = [...studentsRaw]
        .sort((a, b) => (nPorEstudiante.get(b.rut) ?? 0) - (nPorEstudiante.get(a.rut) ?? 0) || a.nombre.localeCompare(b.nombre, "es"))
        .map((s) => ({
          key: s.rut, label: s.nombre, sub: `RUT ${formatRut(s.rut)} · ${s.carrera}`,
          count: nPorEstudiante.get(s.rut) ?? 0, countText: pl(nPorEstudiante.get(s.rut) ?? 0, "atención", "atenciones"),
          href: buildHref(BASE, { vista: "estudiante", estudiante: s.rut }),
        }));
      picker = <SegmentPicker title="Elige un estudiante" subtitle="Busca por nombre, RUT o carrera." items={items} searchable emptyText="Todavía no hay estudiantes." />;
      lista = [];
    } else {
      lista = rows.filter((r) => r.studentRut === estudianteSel.rut);
      crumbs = <SegmentCrumbs trail={[{ label: "Estudiantes", href: buildHref(BASE, { vista: "estudiante" }) }, { label: estudianteSel.nombre }]} />;
    }
  } else if (vista === "estado") {
    subtitle = "Atenciones agrupadas por su estado.";
    if (!estadoSel) {
      const items: PickerItem[] = ESTADOS.map((e) => ({
        key: e.value, label: e.label, count: nPorEstado.get(e.value) ?? 0, countText: pl(nPorEstado.get(e.value) ?? 0, "atención", "atenciones"),
        href: buildHref(BASE, { vista: "estado", estado: e.value }),
      }));
      picker = <SegmentPicker title="Elige un estado" items={items} emptyText="" />;
      lista = [];
    } else {
      lista = rows.filter((r) => r.estado === estadoSel);
      crumbs = (
        <SegmentCrumbs
          trail={[{ label: "Estados", href: buildHref(BASE, { vista: "estado" }) }, { label: ESTADOS.find((e) => e.value === estadoSel)!.label }]}
          chipsLabel="Estado:"
          chips={ESTADOS.map((e) => ({ label: e.label, href: buildHref(BASE, { vista: "estado", estado: e.value }), active: estadoSel === e.value, count: nPorEstado.get(e.value) ?? 0 }))}
        />
      );
    }
  }

  return (
    <>
      <Topbar title="Atenciones" subtitle={subtitle}
        action={<AtencionFormModal students={studentsRaw} coordinadores={coordinadores} sessionNombre={scope.nombre} isAdmin={scope.isAdmin} />} />
      <div className="content">
        {picker}
        {crumbs}
        {refine && <div style={{ marginBottom: 14 }}>{refine}</div>}
        {!picker && <AtencionesView key={`${vista}|${areaSel}|${carreraSel}|${estudianteSel?.rut ?? ""}|${estadoSel}`} rows={lista} />}
      </div>
    </>
  );
}
