import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/auth";

// ============================================================================
// Alcance de cada usuario: el administrador ve todas las carreras; un coordinador
// solo ve a los estudiantes (y sus atenciones) de las carreras que el administrador
// le asignó. Todas las páginas y acciones que leen o escriben estudiantes pasan por aquí.
// ============================================================================

export type Scope = {
  userId: string;
  nombre: string;
  email: string;
  isAdmin: boolean;
  /** Nombres de carreras permitidas; `null` = todas (administrador). */
  carreras: string[] | null;
  /** Filtro de Prisma para `student.findMany({ where })`. */
  studentWhere: Prisma.StudentWhereInput;
  /** Filtro de Prisma para `atencion.findMany({ where })` (las atenciones de esos estudiantes). */
  atencionWhere: Prisma.AtencionWhereInput;
};

export async function getScopeForUser(user: { id: string; email: string; nombre: string }): Promise<Scope> {
  const isAdmin = isAdminEmail(user.email);
  let carreras: string[] | null = null;
  if (!isAdmin) {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { carreras: { select: { nombre: true } } } });
    carreras = (u?.carreras ?? []).map((c) => c.nombre);
  }
  const studentWhere: Prisma.StudentWhereInput = carreras === null ? {} : { carrera: { in: carreras } };
  return {
    userId: user.id, nombre: user.nombre, email: user.email, isAdmin, carreras,
    studentWhere,
    atencionWhere: carreras === null ? {} : { student: { carrera: { in: carreras } } },
  };
}

/** Alcance del usuario con sesión iniciada, o `null` si no hay sesión válida. */
export async function getScope(): Promise<Scope | null> {
  const session = await getSession();
  return session ? getScopeForUser({ id: session.sub, email: session.email, nombre: session.nombre }) : null;
}

/** Igual que getScope pero lanza si no hay sesión (para Server Actions). */
export async function requireScope(): Promise<Scope> {
  const scope = await getScope();
  if (!scope) throw new Error("No autorizado");
  return scope;
}

export const puedeVerCarrera = (scope: Scope, carrera: string) => scope.carreras === null || scope.carreras.includes(carrera);

/** Lanza si el estudiante no existe o es de una carrera que el usuario no puede atender. */
export async function assertStudentAccess(scope: Scope, studentRut: string) {
  const n = await prisma.student.count({ where: { rut: studentRut, ...scope.studentWhere } });
  if (n === 0) throw new Error("No tienes acceso a este estudiante.");
}

/** Carreras del catálogo que el usuario puede usar (todas para el administrador). */
export async function carrerasDisponibles(scope: Scope): Promise<string[]> {
  const all = await prisma.carrera.findMany({ orderBy: { nombre: "asc" }, select: { nombre: true } });
  const names = all.map((c) => c.nombre);
  return scope.carreras === null ? names : names.filter((n) => scope.carreras!.includes(n));
}
