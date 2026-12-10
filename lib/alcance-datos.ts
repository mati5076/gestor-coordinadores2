import { porPeticion } from "@/lib/por-peticion";
import { prisma } from "@/lib/prisma";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import type { StudentDTO, AtencionDTO } from "@/lib/logic";
import type { Scope } from "@/lib/scope";

// ============================================================================
// Lectura ÚNICA de estudiantes + materias + atenciones de un alcance (carreras de un usuario).
//
// Antes, en cada petición, el layout (avisos de riesgo) y la página (panel) leían de la base de datos
// lo mismo por separado. Ahora:
//   1) React `cache` → dentro de una misma petición se lee UNA sola vez, aunque lo pidan el layout y la página.
//   2) Caché breve entre peticiones (por defecto 15 s) + «single-flight»: si 25 usuarios abren el panel al mismo tiempo
//      con el mismo alcance (p. ej. todos los administradores / el panel global) solo se hace UNA consulta.
//   3) Cualquier cambio (crear/editar/eliminar…) pasa por `revalidar()` (lib/revalidar.ts) que vacía esta caché,
//      así quien guarda algo ve sus datos al instante en esa instancia del servidor.
// Se desactiva con DATOS_CACHE_TTL_MS=0.
// ============================================================================

export type DatosAlcance = { students: StudentDTO[]; todas: AtencionDTO[] };

const TTL_MS = Number(process.env.DATOS_CACHE_TTL_MS ?? 15_000);
const MAX_CLAVES = 60;
const store = new Map<string, { t: number; p: Promise<DatosAlcance> }>();

/** Vacía la caché entre peticiones (se llama cuando cambian los datos). */
export function invalidarDatos() {
  store.clear();
}

async function leer(studentWhere: Scope["studentWhere"], atencionWhere: Scope["atencionWhere"]): Promise<DatosAlcance> {
  const [studentsRaw, atencionesRaw] = await Promise.all([
    prisma.student.findMany({ where: studentWhere, include: withMaterias }),
    prisma.atencion.findMany({ where: atencionWhere }),
  ]);
  return { students: studentsRaw.map(toStudentDTO), todas: atencionesRaw.map(toAtencionDTO) };
}

const leerCompartido = porPeticion(async (clave: string): Promise<DatosAlcance> => {
  const now = Date.now();
  if (TTL_MS > 0) {
    const hit = store.get(clave);
    if (hit && now - hit.t < TTL_MS) return hit.p;
  }
  const [sw, aw] = JSON.parse(clave) as [Scope["studentWhere"], Scope["atencionWhere"]];
  const p = leer(sw, aw);
  if (TTL_MS > 0) {
    if (store.size >= MAX_CLAVES) for (const [k, v] of store) if (now - v.t >= TTL_MS) store.delete(k);
    if (store.size >= MAX_CLAVES) store.clear();
    store.set(clave, { t: now, p });
    // Si la consulta falla no se deja guardada.
    p.catch(() => { if (store.get(clave)?.p === p) store.delete(clave); });
  }
  return p;
});

/** Estudiantes (con materias) y atenciones del alcance. Los arreglos devueltos son compartidos: NO se deben modificar. */
export function datosDelAlcance(scope: Pick<Scope, "studentWhere" | "atencionWhere">): Promise<DatosAlcance> {
  return leerCompartido(JSON.stringify([scope.studentWhere, scope.atencionWhere]));
}
