import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isAdminUser, isSuperAdminEmail } from "@/lib/auth";
import { PERMISOS_ADMIN, MENSAJE_SIN_PERMISO, permisosDeUsuario, type Permisos, type PermisoClave } from "@/lib/permisos";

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
  /** Super administrador: además decide quién es administrador. */
  isSuperAdmin: boolean;
  /** Nombres de carreras permitidas; `null` = todas (administrador). */
  carreras: string[] | null;
  /** Permisos del usuario (el administrador tiene todos). */
  permisos: Permisos;
  /** Filtro de Prisma para `student.findMany({ where })`: solo estudiantes activos (no eliminados) de sus carreras. */
  studentWhere: Prisma.StudentWhereInput;
  /** Filtro de Prisma para `atencion.findMany({ where })`: atenciones activas de esos estudiantes. */
  atencionWhere: Prisma.AtencionWhereInput;
  /** Estudiantes eliminados (soft delete) de sus carreras: para la vista «Eliminados» y para restaurarlos. */
  studentEliminadosWhere: Prisma.StudentWhereInput;
};

// `cache`: el layout y la página piden el mismo alcance en una petición; la consulta se hace una sola vez.
const scopeCache = cache(async (id: string, email: string, nombre: string): Promise<Scope> => scopeDeUsuario({ id, email, nombre }));
export const getScopeForUser = (user: { id: string; email: string; nombre: string }): Promise<Scope> => scopeCache(user.id, user.email, user.nombre);

async function scopeDeUsuario(user: { id: string; email: string; nombre: string }): Promise<Scope> {
  const u = await prisma.user.findUnique({
    where: { id: user.id },
    select: { esAdmin: true, carreras: { select: { nombre: true } }, permEliminar: true, permImportar: true, permExportar: true, panelOcultos: true },
  });
  const isAdmin = isAdminUser({ email: user.email, esAdmin: u?.esAdmin });
  let carreras: string[] | null = null;
  let permisos: Permisos = PERMISOS_ADMIN;
  if (!isAdmin) {
    carreras = (u?.carreras ?? []).map((c) => c.nombre);
    // Si la cuenta ya no existe no se le da ningún permiso.
    permisos = u ? permisosDeUsuario(u) : { eliminar: false, importar: false, exportar: false, panelOcultos: [] };
  }
  const delAlcance: Prisma.StudentWhereInput = carreras === null ? {} : { carrera: { in: carreras } };
  return {
    userId: user.id, nombre: user.nombre, email: user.email, isAdmin, isSuperAdmin: isSuperAdminEmail(user.email), carreras, permisos,
    // Solo lo que NO está eliminado: un estudiante eliminado y su historial desaparecen de todas las pantallas, alertas y correos.
    studentWhere: { ...delAlcance, deletedAt: null },
    atencionWhere: { deletedAt: null, student: { ...delAlcance, deletedAt: null } },
    studentEliminadosWhere: { ...delAlcance, deletedAt: { not: null } },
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

/** Mensaje de error si el usuario no tiene el permiso (o `null` si lo tiene). Se valida siempre en el servidor, no solo ocultando botones. */
export const errorSinPermiso = (scope: Scope, permiso: PermisoClave): string | null => (scope.permisos[permiso] ? null : MENSAJE_SIN_PERMISO[permiso]);
