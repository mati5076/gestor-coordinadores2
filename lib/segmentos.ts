import { prisma } from "@/lib/prisma";
import type { Scope } from "@/lib/scope";

// ============================================================================
// Segmentación por área y carrera (Estudiantes y Atenciones).
//
// Relaciones reales de la base de datos:
//   Student.carrera (texto)  ──►  Carrera.nombre  ──►  Carrera.area
//   Atencion.studentRut      ──►  Student.rut
// El área de un estudiante es la de su carrera; el de una atención, la de la carrera de su estudiante.
// Respeta el alcance del usuario: un coordinador solo ve las carreras (y, por tanto, áreas) que se le asignaron.
// ============================================================================

export const SIN_AREA = "Sin área asignada";

export type CarreraArea = { nombre: string; area: string };

/** Carreras que el usuario puede ver, con su área (SIN_AREA si el administrador aún no se la asignó). */
export async function carrerasConArea(scope: Scope): Promise<CarreraArea[]> {
  const where = scope.carreras === null ? undefined : { nombre: { in: scope.carreras } };
  try {
    const rows = await prisma.carrera.findMany({ where, orderBy: { nombre: "asc" }, select: { nombre: true, area: true } });
    return rows.map((r) => ({ nombre: r.nombre, area: r.area?.replace(/\s+/g, " ").trim() || SIN_AREA }));
  } catch (e) {
    // Si todavía no se ejecutó `npx prisma db push` (columna "area" inexistente), la app sigue funcionando sin áreas.
    console.error("No se pudo leer Carrera.area. Ejecuta `npx prisma db push`.", e);
    const rows = await prisma.carrera.findMany({ where, orderBy: { nombre: "asc" }, select: { nombre: true } });
    return rows.map((r) => ({ nombre: r.nombre, area: SIN_AREA }));
  }
}

/** Orden alfabético con "Sin área asignada" siempre al final. */
export const ordenarAreas = (a: string, b: string) => (a === SIN_AREA ? 1 : b === SIN_AREA ? -1 : a.localeCompare(b, "es"));

export type AreaInfo = { area: string; carreras: string[] };

export function agruparPorArea(carreras: CarreraArea[]): AreaInfo[] {
  const m = new Map<string, string[]>();
  for (const c of carreras) m.set(c.area, [...(m.get(c.area) ?? []), c.nombre]);
  return [...m.entries()].sort((a, b) => ordenarAreas(a[0], b[0])).map(([area, cs]) => ({ area, carreras: cs.sort((a, b) => a.localeCompare(b, "es")) }));
}

/** Función que devuelve el área de una carrera (SIN_AREA si la carrera no está en el catálogo). */
export function areaResolver(carreras: CarreraArea[]) {
  const m = new Map(carreras.map((c) => [c.nombre, c.area]));
  return (carrera: string) => m.get(carrera) ?? SIN_AREA;
}

export const pl = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Agrega al catálogo las carreras que tienen estudiantes pero no figuran en la tabla Carrera (quedan "sin área"). */
export function completarCatalogo(catalogo: CarreraArea[], carrerasDeEstudiantes: string[]): CarreraArea[] {
  const conocidas = new Set(catalogo.map((c) => c.nombre));
  const extra = [...new Set(carrerasDeEstudiantes)].filter((c) => !conocidas.has(c)).map((nombre) => ({ nombre, area: SIN_AREA }));
  return [...catalogo, ...extra];
}

/** Cuenta ocurrencias por clave. */
export function contar<T>(items: T[], key: (t: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1);
  return m;
}
