"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "@/lib/revalidar";
import { MODALIDADES } from "@/lib/logic";
import { requireScope, assertStudentAccess, carrerasDisponibles, errorSinPermiso } from "@/lib/scope";
import { randomBytes } from "crypto";
import { normalizeRut, formatRut, esRutListaNegra, MSG_RUT_LISTA_NEGRA } from "@/lib/rut";
import { registrarBitacora } from "@/lib/bitacora";
import { errorMotivo } from "@/lib/validacion";

/** `rut` viene en createStudent/updateStudent: el RUT (normalizado) con el que quedó guardado el estudiante. */
export type StudentActionResult = { ok: boolean; message?: string; rut?: string };

const MAX_MATERIAS = 30;
const RENDIMIENTOS = ["alto", "medio", "bajo"];

type MateriaInput = {
  id?: string;
  nombre: string;
  modalidad: string | null;
  asistenciaMinima: number | null;
  asistencia: number;
  rendimiento: string;
  evaluacionesPerdidas: number;
};

const num = (v: unknown): number | null => {
  const s = String(v ?? "").replace("%", "").replace(",", ".").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const pct = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

/**
 * Lee la lista de materias que manda el formulario (un campo oculto `materias` con JSON).
 * Cada materia lleva su propio tipo, asistencia, rendimiento y evaluaciones no rendidas.
 */
function parseMaterias(raw: FormDataEntryValue | null): { materias: MateriaInput[] } | { error: string } {
  let arr: any[];
  try {
    arr = JSON.parse(String(raw || "[]"));
    if (!Array.isArray(arr)) throw new Error();
  } catch {
    return { error: "No se pudieron leer las materias. Recarga la página e inténtalo de nuevo." };
  }
  if (arr.length > MAX_MATERIAS) return { error: `Máximo ${MAX_MATERIAS} materias por estudiante.` };

  const out: MateriaInput[] = [];
  const vistos = new Set<string>();
  for (let i = 0; i < arr.length; i++) {
    const m = arr[i] ?? {};
    const nombre = String(m.nombre ?? "").replace(/\s+/g, " ").trim();
    if (!nombre) return { error: `Escribe el nombre de la materia ${i + 1}.` };
    const key = nombre.toLowerCase();
    if (vistos.has(key)) return { error: `La materia "${nombre}" está repetida.` };
    vistos.add(key);

    // Tipo de materia y su asistencia mínima. Online = sin asistencia.
    const tipo = String(m.modalidad ?? "");
    let modalidad: string | null = null;
    let asistenciaMinima: number | null = null;
    if (tipo === "online") modalidad = "online";
    else {
      const preset = MODALIDADES.find((x) => x.value === tipo);
      if (preset) {
        modalidad = preset.value;
        if (preset.min !== null) asistenciaMinima = preset.min;
        else {
          const n = num(m.asistenciaMinima); // "otra": el coordinador escribe el mínimo
          asistenciaMinima = n === null ? null : pct(n);
        }
      }
    }

    const asis = num(m.asistencia);
    const evals = num(m.evaluacionesPerdidas);
    out.push({
      id: typeof m.id === "string" && m.id ? m.id : undefined,
      nombre,
      modalidad,
      asistenciaMinima,
      asistencia: asis === null ? 100 : pct(asis),
      rendimiento: RENDIMIENTOS.includes(String(m.rendimiento)) ? String(m.rendimiento) : "medio",
      evaluacionesPerdidas: evals === null ? 0 : Math.max(0, Math.round(evals)),
    });
  }
  return { materias: out };
}

function parseStudent(formData: FormData) {
  return {
    rutRaw: String(formData.get("rut") || "").trim(),
    nombre: String(formData.get("nombre") || "").trim(),
    matricula: String(formData.get("matricula") || "").trim(),
    carrera: String(formData.get("carrera") || "").trim(),
    email: String(formData.get("email") || "").trim() || null,
    telefono: String(formData.get("telefono") || "").trim() || null,
    riesgoManual: (String(formData.get("riesgoManual") || "") || null) as string | null,
    abandono: formData.get("abandono") === "on",
  };
}

const revalidar = (rut?: string) => {
  revalidatePath("/estudiantes");
  if (rut) revalidatePath(`/estudiantes/${rut}`);
  revalidatePath("/");
  revalidatePath("/alertas");
  revalidatePath("/atenciones");
};

/** ¿El error de Prisma es una clave duplicada (P2002)? Devuelve qué campo chocó: "rut", "matricula" u "otro". */
function duplicado(e: unknown): "rut" | "matricula" | "otro" | null {
  const err = e as { code?: string; meta?: { target?: unknown } };
  if (err?.code !== "P2002") return null;
  const t = Array.isArray(err.meta?.target) ? (err.meta!.target as string[]).join(",") : String(err.meta?.target ?? "");
  if (/matricula/i.test(t)) return "matricula";
  if (/rut|pkey/i.test(t)) return "rut";
  return "otro";
}

/** Texto de las materias para comparar antes/después de editar (orden y mayúsculas no importan). */
const firmaMaterias = (ms: { nombre: string; modalidad: string | null; asistenciaMinima: number | null; asistencia: number; rendimiento: string; evaluacionesPerdidas: number }[]) =>
  JSON.stringify(
    ms.map((m) => [m.nombre.toLowerCase(), m.modalidad ?? "", m.asistenciaMinima ?? "", m.asistencia, m.rendimiento, m.evaluacionesPerdidas]).sort()
  );

// Server Actions: se llaman directamente desde el <form action={...}> en el
// cliente. Next.js se encarga del viaje red -> servidor, sin que tengas que
// escribir un endpoint /api a mano.

export async function createStudent(formData: FormData): Promise<StudentActionResult> {
  const scope = await requireScope();
  const { rutRaw, ...d } = parseStudent(formData);
  if (!d.nombre || !d.matricula) return { ok: false, message: "Nombre y matrícula son obligatorios." };
  const rut = normalizeRut(rutRaw);
  if (!rut) return { ok: false, message: rutRaw ? "El RUT no es válido (revisa el dígito verificador). Ejemplo: 12.345.678-5." : "El RUT es obligatorio." };
  if (esRutListaNegra(rut)) return { ok: false, message: MSG_RUT_LISTA_NEGRA };
  if (!d.carrera) return { ok: false, message: "Selecciona la carrera." };
  if (!(await carrerasDisponibles(scope)).includes(d.carrera)) return { ok: false, message: "No puedes registrar estudiantes de esa carrera." };
  const parsed = parseMaterias(formData.get("materias"));
  if ("error" in parsed) return { ok: false, message: parsed.error };

  try {
    await prisma.student.create({
      data: { rut, ...d, materias: { create: parsed.materias.map(({ id: _id, ...m }) => m) } },
    });
  } catch (e) {
    const dup = duplicado(e);
    if (dup === "rut" || dup === "matricula") {
      // ¿El que choca es un estudiante eliminado (soft delete)? Entonces no se puede crear de nuevo: hay que restaurarlo.
      const choque = await prisma.student.findFirst({ where: dup === "rut" ? { rut } : { matricula: d.matricula }, select: { deletedAt: true } });
      const cual = dup === "rut" ? `el RUT ${formatRut(rut)}` : `la matrícula ${d.matricula}`;
      if (choque?.deletedAt) {
        return { ok: false, message: `Ya existe un estudiante con ${cual}, pero está eliminado. En vez de crearlo de nuevo, restáuralo desde Estudiantes → Eliminados${scope.permisos.eliminar ? "" : " (pídele el permiso al administrador)"}.` };
      }
      return { ok: false, message: `Ya existe un estudiante con ${cual}.` };
    }
    throw e;
  }
  await registrarBitacora({
    tipo: "estudiante", accion: "creó",
    titulo: `Nuevo estudiante: ${d.nombre} (${formatRut(rut)})`,
    detalle: [
      `Carrera: ${d.carrera} · Matrícula: ${d.matricula}`,
      `Materias: ${parsed.materias.length ? parsed.materias.map((m) => m.nombre).join(", ") : "ninguna"}`,
      d.riesgoManual && `Riesgo asignado manualmente: ${d.riesgoManual}`,
      d.abandono && "Registrado con abandono.",
    ].filter(Boolean).join("\n"),
    actor: scope, studentRut: rut, studentNombre: d.nombre,
  });
  revalidar();
  return { ok: true, rut };
}

/** `rutActual` es el RUT con el que el estudiante está guardado hoy; el formulario puede traer uno corregido. */
export async function updateStudent(rutActual: string, formData: FormData): Promise<StudentActionResult> {
  const scope = await requireScope();
  await assertStudentAccess(scope, rutActual);
  const { rutRaw, ...d } = parseStudent(formData);
  if (!d.nombre || !d.matricula) return { ok: false, message: "Nombre y matrícula son obligatorios." };
  // Si el RUT no se tocó se acepta tal cual (así se pueden editar fichas con un RUT provisorio de la migración);
  // si se cambió, el nuevo debe ser válido. El cambio se propaga solo a materias y atenciones (ON UPDATE CASCADE).
  const rutNuevo = rutRaw === "" || rutRaw === rutActual || rutRaw === formatRut(rutActual) ? rutActual : normalizeRut(rutRaw);
  if (!rutNuevo) return { ok: false, message: "El RUT no es válido (revisa el dígito verificador). Ejemplo: 12.345.678-5." };
  if (rutNuevo !== rutActual && esRutListaNegra(rutNuevo)) return { ok: false, message: MSG_RUT_LISTA_NEGRA };
  if (!d.carrera) return { ok: false, message: "Selecciona la carrera." };
  const actual = await prisma.student.findUnique({ where: { rut: rutActual }, include: { materias: true } });
  if (!actual) return { ok: false, message: "El estudiante ya no existe." };
  // Se puede conservar la carrera que ya tenía; para cambiarla debe ser una que el usuario pueda atender.
  if (d.carrera !== actual.carrera && !(await carrerasDisponibles(scope)).includes(d.carrera)) {
    return { ok: false, message: "No puedes mover al estudiante a esa carrera." };
  }
  const parsed = parseMaterias(formData.get("materias"));
  if ("error" in parsed) return { ok: false, message: parsed.error };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.student.update({ where: { rut: rutActual }, data: { ...d, rut: rutNuevo } });
      if (rutNuevo !== rutActual) await tx.alertEmailLog.updateMany({ where: { studentRut: rutActual }, data: { studentRut: rutNuevo } });

      // Sincroniza las materias: las que ya no vienen se borran, las que traen id se actualizan, las demás se crean.
      const existentes = new Set((await tx.materia.findMany({ where: { studentRut: rutNuevo }, select: { id: true } })).map((m) => m.id));
      const conservar = new Set(parsed.materias.filter((m) => m.id && existentes.has(m.id)).map((m) => m.id as string));
      await tx.materia.deleteMany({ where: { studentRut: rutNuevo, id: { notIn: [...conservar] } } });
      for (const { id: mid, ...m } of parsed.materias) {
        if (mid && conservar.has(mid)) await tx.materia.update({ where: { id: mid }, data: m });
        else await tx.materia.create({ data: { ...m, studentRut: rutNuevo } });
      }
    });
  } catch (e) {
    const dup = duplicado(e);
    if (dup === "rut") return { ok: false, message: `Ya existe otro estudiante con el RUT ${formatRut(rutNuevo)}.` };
    if (dup === "matricula") return { ok: false, message: `Ya existe otro estudiante con la matrícula ${d.matricula}.` };
    if (dup) return { ok: false, message: "Una de las materias ya existe para este estudiante." };
    throw e;
  }

  // Bitácora: solo lo que cambió.
  const cambios: string[] = [];
  const cmp = (campo: string, antes: string | null, despues: string | null) => {
    if ((antes ?? "") !== (despues ?? "")) cambios.push(`${campo}: ${antes || "—"} → ${despues || "—"}`);
  };
  cmp("RUT", rutNuevo !== rutActual ? formatRut(rutActual) : null, rutNuevo !== rutActual ? formatRut(rutNuevo) : null);
  cmp("Nombre", actual.nombre, d.nombre);
  cmp("Matrícula", actual.matricula, d.matricula);
  cmp("Carrera", actual.carrera, d.carrera);
  cmp("Correo", actual.email, d.email);
  cmp("Teléfono", actual.telefono, d.telefono);
  cmp("Riesgo manual", actual.riesgoManual, d.riesgoManual);
  if (actual.abandono !== d.abandono) cambios.push(d.abandono ? "Abandono: se registró el abandono del estudiante" : "Abandono: se quitó el abandono");
  const materiasNuevas = parsed.materias.map(({ id: _id, ...m }) => m);
  if (firmaMaterias(actual.materias) !== firmaMaterias(materiasNuevas)) {
    cambios.push(`Materias modificadas (${actual.materias.length} → ${materiasNuevas.length}): ${materiasNuevas.map((m) => m.nombre).join(", ") || "ninguna"}`);
  }
  if (cambios.length) {
    await registrarBitacora({
      tipo: "estudiante", accion: "actualizó",
      titulo: `Datos del estudiante modificados: ${d.nombre} (${formatRut(rutNuevo)})`,
      detalle: cambios.join("\n"),
      actor: scope, studentRut: rutNuevo, studentNombre: d.nombre,
    });
  }
  revalidar(rutActual);
  revalidar(rutNuevo);
  return { ok: true, rut: rutNuevo };
}

/**
 * Eliminación LÓGICA (soft delete) de un estudiante. Requiere el permiso «eliminar» (el administrador siempre lo tiene) y
 * que el estudiante sea de una carrera que el usuario atiende.
 *
 * No se borra nada: el estudiante y todas sus atenciones se marcan con la misma fecha y un identificador de eliminación
 * (`deleteBatch`). Mientras estén marcados desaparecen de las listas, el panel, las alertas, los avisos y los correos de riesgo
 * (todo se calcula con `deletedAt: null`, ver lib/scope.ts). Se revierte con restoreStudent. La bitácora conserva quién lo eliminó y por qué.
 */
export async function deleteStudent(rut: string, motivo: string): Promise<StudentActionResult> {
  const scope = await requireScope();
  const sinPermiso = errorSinPermiso(scope, "eliminar");
  if (sinPermiso) return { ok: false, message: sinPermiso };
  // El motivo es obligatorio también en el servidor (no basta con deshabilitar el botón en pantalla).
  const motivoLimpio = (motivo ?? "").replace(/\s+/g, " ").trim();
  const errMotivo = errorMotivo(motivoLimpio);
  if (errMotivo) return { ok: false, message: errMotivo };
  try {
    await assertStudentAccess(scope, rut);
  } catch {
    return { ok: false, message: "El estudiante ya no existe o no tienes acceso a él." };
  }
  const actual = await prisma.student.findUnique({
    where: { rut },
    select: { nombre: true, carrera: true, _count: { select: { atenciones: { where: { deletedAt: null } }, materias: true } } },
  });
  if (!actual) return { ok: false, message: "El estudiante ya no existe." };

  // Todo en una sola transacción: o se elimina completo o no se elimina nada.
  const lote = randomBytes(8).toString("hex");
  const ahora = new Date();
  const marca = { deletedAt: ahora, deletedBy: scope.nombre, deleteBatch: lote };
  await prisma.$transaction([
    // Solo las atenciones que seguían activas: las que ya se habían eliminado por separado conservan su propia marca y NO se restauran con el estudiante.
    prisma.atencion.updateMany({ where: { studentRut: rut, deletedAt: null }, data: marca }),
    prisma.alertEmailLog.deleteMany({ where: { studentRut: rut } }),
    prisma.coordinatorAlertLog.deleteMany({ where: { studentRut: rut } }),
    prisma.student.update({ where: { rut }, data: { ...marca, deletedMotivo: motivoLimpio.slice(0, 300) } }),
  ]);

  await registrarBitacora({
    tipo: "estudiante", accion: "eliminó",
    titulo: `Estudiante eliminado: ${actual.nombre} (${formatRut(rut)})`,
    detalle: `Motivo: ${motivoLimpio.slice(0, 300)}\nCarrera: ${actual.carrera}. Se eliminaron también ${actual._count.atenciones} atención(es) y se ocultaron sus ${actual._count.materias} materia(s) y alertas.\nSe puede restaurar desde Estudiantes → Eliminados (vuelven el estudiante y esas atenciones).`,
    actor: scope, studentRut: rut, studentNombre: actual.nombre,
  });
  revalidar(rut);
  return { ok: true };
}

/**
 * Revierte la eliminación lógica de un estudiante: lo restaura junto con TODAS las atenciones que se eliminaron con él
 * (las que comparten su `deleteBatch`). Los casos que ya estaban eliminados por separado antes siguen eliminados.
 * Requiere el permiso «eliminar».
 */
export async function restoreStudent(rut: string): Promise<StudentActionResult & { atencionesRestauradas?: number }> {
  const scope = await requireScope();
  const sinPermiso = errorSinPermiso(scope, "eliminar");
  if (sinPermiso) return { ok: false, message: sinPermiso };
  const st = await prisma.student.findFirst({
    where: { rut, ...scope.studentEliminadosWhere },
    select: { nombre: true, carrera: true, deleteBatch: true },
  });
  if (!st) return { ok: false, message: "Ese estudiante no está eliminado, no existe o no es de una de tus carreras." };

  const restauradas = await prisma.$transaction(async (tx) => {
    await tx.student.update({ where: { rut }, data: { deletedAt: null, deletedBy: null, deletedMotivo: null, deleteBatch: null } });
    if (!st.deleteBatch) return 0;
    const r = await tx.atencion.updateMany({
      where: { studentRut: rut, deleteBatch: st.deleteBatch, deletedAt: { not: null } },
      data: { deletedAt: null, deletedBy: null, deleteBatch: null },
    });
    return r.count;
  });

  await registrarBitacora({
    tipo: "estudiante", accion: "restauró",
    titulo: `Estudiante restaurado: ${st.nombre} (${formatRut(rut)})`,
    detalle: `Carrera: ${st.carrera}. Se restauraron también ${restauradas} atención(es) que se habían eliminado junto con el estudiante.`,
    actor: scope, studentRut: rut, studentNombre: st.nombre,
  });
  revalidar(rut);
  return { ok: true, rut, atencionesRestauradas: restauradas };
}
