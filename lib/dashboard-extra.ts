// ============================================================================
// Datos extra del Panel general (rediseño): serie mensual para el gráfico de líneas comparativo,
// próximos seguimientos («Upcoming Deadlines») y atenciones recientes para la tabla inferior.
// Puro TypeScript (sin Prisma ni React) para poder usarlo en el servidor y en pruebas.
// ============================================================================

import { daysBetween, type AtencionDTO, type StudentDTO } from "@/lib/logic";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export type SerieMes = { key: string; mes: string; registradas: number; cerradas: number };

/**
 * Últimos `meses` meses (incluido el actual): atenciones registradas (por fecha de la atención)
 * frente a casos cerrados (por fecha de cierre). `hoy` = "YYYY-MM-DD".
 */
export function serieMensual(atenciones: AtencionDTO[], hoy: string, meses = 6): SerieMes[] {
  const [y, m] = hoy.split("-").map(Number);
  const out: SerieMes[] = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push({ key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, mes: MESES[d.getUTCMonth()], registradas: 0, cerradas: 0 });
  }
  const porKey = new Map(out.map((o) => [o.key, o]));
  for (const a of atenciones) {
    const r = porKey.get(a.fecha.slice(0, 7));
    if (r) r.registradas++;
    if (a.estado === "cerrado" && a.fechaCierre) {
      const c = porKey.get(a.fechaCierre.slice(0, 7));
      if (c) c.cerradas++;
    }
  }
  return out;
}

export type SeguimientoItem = {
  id: string; studentRut: string; nombre: string; tema: string; fecha: string;
  /** Días desde hoy hasta la fecha comprometida (negativo = vencido). */
  dias: number; vencido: boolean; estado: AtencionDTO["estado"];
};

/** Seguimientos comprometidos de casos aún no cerrados: primero los que vienen (del más cercano al más lejano) y después los vencidos más recientes. */
export function proximosSeguimientos(atenciones: AtencionDTO[], students: StudentDTO[], hoy: string, max = 5): SeguimientoItem[] {
  const nombres = new Map(students.map((s) => [s.rut, s.nombre]));
  const items: SeguimientoItem[] = atenciones
    .filter((a) => a.estado !== "cerrado" && !!a.fechaSeguimientoComprometido)
    .map((a) => {
      const dias = daysBetween(hoy, a.fechaSeguimientoComprometido as string);
      return { id: a.id, studentRut: a.studentRut, nombre: nombres.get(a.studentRut) ?? "—", tema: a.tema, fecha: a.fechaSeguimientoComprometido as string, dias, vencido: dias < 0, estado: a.estado };
    });
  const futuros = items.filter((i) => !i.vencido).sort((a, b) => a.dias - b.dias);
  const vencidos = items.filter((i) => i.vencido).sort((a, b) => b.dias - a.dias);
  return [...futuros, ...vencidos].slice(0, max);
}

export type RecienteRow = {
  id: string; studentRut: string; nombre: string; carrera: string; fecha: string; tipo: string; tema: string;
  responsable: string; duracionMin: number; estado: AtencionDTO["estado"];
};

/** Las `max` atenciones más recientes (por fecha, y a igual fecha, las últimas modificadas), con el nombre y la carrera del estudiante. */
export function atencionesRecientes(atenciones: AtencionDTO[], students: StudentDTO[], max = 8): RecienteRow[] {
  const porRut = new Map(students.map((s) => [s.rut, s]));
  return [...atenciones]
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, max)
    .map((a) => ({
      id: a.id, studentRut: a.studentRut, nombre: porRut.get(a.studentRut)?.nombre ?? "—", carrera: porRut.get(a.studentRut)?.carrera ?? "",
      fecha: a.fecha, tipo: a.tipo, tema: a.tema, responsable: a.responsable,
      duracionMin: a.duracionSeg != null ? a.duracionSeg / 60 : a.duracionMin, estado: a.estado,
    }));
}

export type TopEstudianteRow = { rut: string; nombre: string; carrera: string; count: number };

export function topConCarrera(top: { studentRut: string; nombre: string; count: number }[], students: StudentDTO[]): TopEstudianteRow[] {
  const porRut = new Map(students.map((s) => [s.rut, s]));
  return top.map((t) => ({ rut: t.studentRut, nombre: t.nombre, carrera: porRut.get(t.studentRut)?.carrera ?? "", count: t.count }));
}

export type CarreraAtenciones = { carrera: string; count: number; pct: number };

/** Carreras con más atenciones (de mayor a menor). `pct` = % sobre el total de atenciones con carrera conocida. */
export function carrerasConMasAtenciones(atenciones: AtencionDTO[], students: StudentDTO[], max = 3): CarreraAtenciones[] {
  const carreraDe = new Map(students.map((s) => [s.rut, s.carrera]));
  const cuenta = new Map<string, number>();
  let total = 0;
  for (const a of atenciones) {
    const c = carreraDe.get(a.studentRut);
    if (!c) continue;
    cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
    total++;
  }
  return [...cuenta.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
    .slice(0, max)
    .map(([carrera, count]) => ({ carrera, count, pct: total ? Math.round((count / total) * 100) : 0 }));
}
