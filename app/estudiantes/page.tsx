import { prisma } from "@/lib/prisma";
import { computeRisk } from "@/lib/logic";
import { Topbar } from "@/components/ui";
import StudentFormModal from "@/components/StudentFormModal";
import StudentCSVImport from "@/components/StudentCSVImport";
import StudentsView from "@/components/StudentsView";
import SegmentPicker, { type PickerItem } from "@/components/SegmentPicker";
import SegmentCrumbs from "@/components/SegmentCrumbs";
import type { StudentRow, AtencionRow } from "@/components/StudentExport";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { requireScope, carrerasDisponibles } from "@/lib/scope";
import { buildHref } from "@/lib/nav";
import { SIN_AREA, carrerasConArea, completarCatalogo, agruparPorArea, areaResolver, contar, pl } from "@/lib/segmentos";

export const dynamic = "force-dynamic";

type SP = { vista?: string; area?: string; carrera?: string };
const BASE = "/estudiantes";
const VISTAS = ["area", "carrera", "con-atenciones"];

export default async function EstudiantesPage({ searchParams }: { searchParams: SP }) {
  const scope = await requireScope();
  const [studentsRaw, atencionesRaw, carreras, carrerasArea] = await Promise.all([
    prisma.student.findMany({ where: scope.studentWhere, include: withMaterias, orderBy: { nombre: "asc" } }),
    prisma.atencion.findMany({ where: scope.atencionWhere }),
    carrerasDisponibles(scope),
    carrerasConArea(scope),
  ]);
  const students = studentsRaw.map(toStudentDTO);
  const atenciones = atencionesRaw.map(toAtencionDTO);

  // Todo se calcula aquí, en el servidor; el componente cliente solo busca, filtra y exporta.
  const rows: StudentRow[] = students.map((s) => {
    const ats = atenciones.filter((a) => a.studentRut === s.rut).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return {
      rut: s.rut, nombre: s.nombre, matricula: s.matricula, carrera: s.carrera, email: s.email ?? null, telefono: s.telefono ?? null,
      riesgoManual: s.riesgoManual, abandono: s.abandono, materias: s.materias,
      riesgo: computeRisk(s, atenciones).level, nAtenciones: ats.length, ultimaAtencion: ats[0]?.fecha ?? null,
    };
  });
  const atRows: AtencionRow[] = atencionesRaw.map((a) => ({
    studentRut: a.studentRut, fecha: a.fecha.toISOString().slice(0, 10), responsable: a.responsable, tipo: a.tipo, tema: a.tema,
    duracionMin: a.duracionMin, estado: a.estado, resueltoPrimerContacto: a.resueltoPrimerContacto,
    fechaSeguimientoComprometido: a.fechaSeguimientoComprometido?.toISOString().slice(0, 10) ?? null,
    fechaCierre: a.fechaCierre?.toISOString().slice(0, 10) ?? null, observaciones: a.observaciones, acuerdos: a.acuerdos,
  }));

  const sinCarreras = !scope.isAdmin && (scope.carreras?.length ?? 0) === 0;

  // ── Segmentación: área → carrera (relaciones reales: Student.carrera → Carrera.area) ──
  const catalogo = completarCatalogo(carrerasArea, rows.map((r) => r.carrera));
  const areaDe = areaResolver(catalogo);
  const areas = agruparPorArea(catalogo);
  const nPorCarrera = contar(rows, (r) => r.carrera);
  const nPorArea = contar(rows, (r) => areaDe(r.carrera));

  const vista = VISTAS.includes(searchParams.vista ?? "") ? searchParams.vista! : "";
  const areaSel = vista === "area" && areas.some((a) => a.area === searchParams.area) ? searchParams.area! : "";
  const carreraOk = catalogo.some((c) => c.nombre === searchParams.carrera) ? searchParams.carrera! : "";
  const carreraSel = vista === "carrera" ? carreraOk : vista === "area" && areaSel && areaDe(carreraOk) === areaSel ? carreraOk : "";

  let lista = rows;
  let picker: React.ReactNode = null;
  let crumbs: React.ReactNode = null;
  let subtitle = scope.isAdmin || !scope.carreras ? "Registro y ficha de cada estudiante en seguimiento." : `Carreras que atiendes: ${scope.carreras.join(", ") || "ninguna asignada"}.`;

  if (vista === "area") {
    subtitle = "Estudiantes agrupados por el área de su carrera.";
    if (!areaSel) {
      const items: PickerItem[] = areas.map((a) => ({
        key: a.area, label: a.area, muted: a.area === SIN_AREA,
        sub: pl(a.carreras.length, "carrera", "carreras"),
        count: nPorArea.get(a.area) ?? 0, countText: pl(nPorArea.get(a.area) ?? 0, "estudiante", "estudiantes"),
        href: buildHref(BASE, { vista: "area", area: a.area }),
      }));
      picker = <SegmentPicker title="Elige un área" subtitle="Se mostrarán solo los estudiantes de las carreras que pertenecen al área." items={items} emptyText="Todavía no hay carreras. El administrador las crea en Administración → Carreras." />;
      lista = [];
    } else {
      const delArea = areas.find((a) => a.area === areaSel)!.carreras;
      lista = rows.filter((r) => areaDe(r.carrera) === areaSel && (!carreraSel || r.carrera === carreraSel));
      crumbs = (
        <SegmentCrumbs
          trail={[
            { label: "Áreas", href: buildHref(BASE, { vista: "area" }) },
            carreraSel ? { label: areaSel, href: buildHref(BASE, { vista: "area", area: areaSel }) } : { label: areaSel },
            ...(carreraSel ? [{ label: carreraSel }] : []),
          ]}
          chipsLabel="Carrera:"
          chips={[
            { label: "Todas las del área", href: buildHref(BASE, { vista: "area", area: areaSel }), active: !carreraSel, count: nPorArea.get(areaSel) ?? 0 },
            ...delArea.map((c) => ({ label: c, href: buildHref(BASE, { vista: "area", area: areaSel, carrera: c }), active: carreraSel === c, count: nPorCarrera.get(c) ?? 0 })),
          ]}
        />
      );
    }
  } else if (vista === "carrera") {
    subtitle = "Estudiantes agrupados por carrera.";
    if (!carreraSel) {
      const items: PickerItem[] = [...catalogo]
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
        .map((c) => ({
          key: c.nombre, label: c.nombre, sub: c.area === SIN_AREA ? undefined : c.area,
          count: nPorCarrera.get(c.nombre) ?? 0, countText: pl(nPorCarrera.get(c.nombre) ?? 0, "estudiante", "estudiantes"),
          href: buildHref(BASE, { vista: "carrera", carrera: c.nombre }),
        }));
      picker = <SegmentPicker title="Elige una carrera" subtitle="Se mostrarán solo los estudiantes de esa carrera." items={items} searchable emptyText="Todavía no hay carreras." />;
      lista = [];
    } else {
      lista = rows.filter((r) => r.carrera === carreraSel);
      crumbs = <SegmentCrumbs trail={[{ label: "Carreras", href: buildHref(BASE, { vista: "carrera" }) }, { label: carreraSel }]} />;
    }
  } else if (vista === "con-atenciones") {
    subtitle = "Estudiantes que ya tienen atenciones registradas, de más a menos.";
    lista = rows.filter((r) => r.nAtenciones > 0).sort((a, b) => b.nAtenciones - a.nAtenciones || a.nombre.localeCompare(b.nombre, "es"));
  }

  return (
    <>
      <Topbar
        title="Estudiantes"
        subtitle={subtitle}
        action={
          <div className="topbar-actions" data-tour="est-acciones">
            <StudentCSVImport />
            <StudentFormModal carreras={carreras} />
          </div>
        }
      />
      <div className="content">
        {sinCarreras && (
          <div className="notice notice-warn">Todavía no tienes carreras asignadas, por eso no ves estudiantes. Pídele al administrador que te asigne las carreras que atiendes.</div>
        )}
        {vista === "area" && !areaSel && areas.length === 1 && areas[0].area === SIN_AREA && scope.isAdmin && (
          <div className="notice notice-warn">Ninguna carrera tiene área todavía. Asígnala en <b>Administración → Carreras</b> y aquí aparecerán agrupadas.</div>
        )}
        {picker}
        {crumbs}
        {!picker &&
          (vista !== "" && lista.length === 0 ? (
            <div className="card empty-state">No hay estudiantes en este grupo.</div>
          ) : (
            <StudentsView key={`${vista}|${areaSel}|${carreraSel}`} students={lista} atenciones={atRows} carreras={carreras} />
          ))}
      </div>
    </>
  );
}
