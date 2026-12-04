"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireScope, assertStudentAccess, errorSinPermiso, type Scope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { coordinadoresDeCarrera } from "@/lib/logic";
import { registrarBitacora, recortar } from "@/lib/bitacora";
import { fmtDate } from "@/lib/dates";
import { formatRut } from "@/lib/rut";
import { fmtSegundos } from "@/lib/duration";

export type AtencionActionResult = { ok: boolean; message?: string };

function parseDate(v: FormDataEntryValue | null) {
  return v ? new Date(String(v)) : null;
}

/** El responsable debe ser un coordinador de la carrera del estudiante (o el valor que la atención ya tenía). */
async function validarResponsable(scope: Scope, studentRut: string, responsable: string, actual?: string): Promise<string | null> {
  if (!responsable) return "Selecciona el responsable de la atención.";
  if (actual !== undefined && responsable === actual) return null;
  const student = await prisma.student.findUnique({ where: { rut: studentRut }, select: { carrera: true } });
  const eligibles = coordinadoresDeCarrera(await coordinadoresDeAtencion(scope), student?.carrera);
  return eligibles.includes(responsable) ? null : "Ese coordinador no atiende la carrera del estudiante.";
}

/** Segundos exactos del cronómetro que manda el formulario (0 – 24 h). null si no vienen o no son un número. */
function parseSegundos(v: FormDataEntryValue | null): number | null {
  if (v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(86_400, Math.max(0, Math.round(n))) : null;
}

const revalidar = () => {
  revalidatePath("/atenciones");
  revalidatePath("/");
  revalidatePath("/estudiantes");
  revalidatePath("/alertas");
};

export async function createAtencion(formData: FormData): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const studentRut = String(formData.get("studentRut"));
  await assertStudentAccess(scope, studentRut);
  // Un coordinador siempre queda como responsable de lo que registra (no se confía en lo que envíe el navegador).
  const responsable = scope.isAdmin ? String(formData.get("responsable") || "").trim() : scope.nombre;
  const err = scope.isAdmin ? await validarResponsable(scope, studentRut, responsable) : null;
  if (err) return { ok: false, message: err };

  const estado = String(formData.get("estado"));
  // Valor exacto del cronómetro (en segundos). Si el caso nace ya cerrado, ese valor queda congelado como tiempo de cierre.
  const duracionSeg = parseSegundos(formData.get("duracionSeg"));
  const creada = await prisma.atencion.create({
    data: {
      studentRut,
      fecha: new Date(String(formData.get("fecha"))),
      responsable,
      tipo: String(formData.get("tipo")),
      tema: String(formData.get("tema")),
      duracionMin: Number(formData.get("duracionMin") || 0),
      duracionSeg,
      tiempoCierreSeg: estado === "cerrado" ? duracionSeg ?? 0 : null,
      observaciones: String(formData.get("observaciones") || "") || null,
      acuerdos: String(formData.get("acuerdos") || "") || null,
      estado,
      resueltoPrimerContacto: formData.get("resueltoPrimerContacto") === "on",
      fechaSeguimientoComprometido: parseDate(formData.get("fechaSeguimientoComprometido")),
      fechaCierre: estado === "cerrado" ? new Date() : null,
    },
    include: { student: { select: { nombre: true } } },
  });
  await registrarBitacora({
    tipo: "atencion", accion: "creó",
    titulo: `Nueva atención ${creada.tipo.toLowerCase()} a ${creada.student.nombre} (${formatRut(studentRut)})`,
    detalle: [
      `Tema: ${creada.tema}`,
      `Fecha: ${fmtDate(creada.fecha.toISOString())} · ${creada.duracionSeg !== null ? fmtSegundos(creada.duracionSeg) : `${creada.duracionMin} min`} · Responsable: ${creada.responsable} · Estado: ${creada.estado}`,
      creada.estado === "cerrado" && `Tiempo registrado al cerrar: ${fmtSegundos(creada.tiempoCierreSeg)}`,
      creada.observaciones && `Observaciones: ${recortar(creada.observaciones)}`,
      creada.acuerdos && `Acuerdos: ${recortar(creada.acuerdos)}`,
      creada.fechaSeguimientoComprometido && `Seguimiento comprometido: ${fmtDate(creada.fechaSeguimientoComprometido.toISOString())}`,
    ].filter(Boolean).join("\n"),
    actor: scope, studentRut, studentNombre: creada.student.nombre,
  });
  revalidar();
  return { ok: true };
}

export async function updateAtencion(id: string, formData: FormData): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const current = await prisma.atencion.findUnique({ where: { id } });
  if (!current || current.deletedAt) return { ok: false, message: "La atención ya no existe." };
  await assertStudentAccess(scope, current.studentRut);
  // Un coordinador no puede reasignar la atención a otra persona: se conserva el responsable actual.
  const responsable = scope.isAdmin ? String(formData.get("responsable") || "").trim() : current.responsable;
  const err = scope.isAdmin ? await validarResponsable(scope, current.studentRut, responsable, current.responsable) : null;
  if (err) return { ok: false, message: err };

  const estado = String(formData.get("estado"));
  const nuevos = {
    fecha: new Date(String(formData.get("fecha"))),
    responsable,
    tipo: String(formData.get("tipo")),
    tema: String(formData.get("tema")),
    duracionMin: Number(formData.get("duracionMin") || 0),
    observaciones: String(formData.get("observaciones") || "") || null,
    acuerdos: String(formData.get("acuerdos") || "") || null,
    estado,
    fechaSeguimientoComprometido: parseDate(formData.get("fechaSeguimientoComprometido")),
  };

  // Al CERRAR el caso se congela el contador de tiempo: segundos exactos entre que se abrió (createdAt) y este instante.
  // Una vez cerrado no se vuelve a calcular (editar otros datos no lo altera); si el caso se reabre, se limpia y se
  // vuelve a congelar en el próximo cierre.
  const ahora = new Date();
  const cierraAhora = estado === "cerrado" && current.estado !== "cerrado";
  const fechaCierre = estado !== "cerrado" ? null : cierraAhora ? ahora : current.fechaCierre ?? ahora;
  const tiempoCierreSeg =
    estado !== "cerrado" ? null
    : cierraAhora ? Math.max(0, Math.round((ahora.getTime() - current.createdAt.getTime()) / 1000))
    : current.tiempoCierreSeg ?? Math.max(0, Math.round(((current.fechaCierre ?? ahora).getTime() - current.createdAt.getTime()) / 1000));

  const actualizada = await prisma.atencion.update({
    where: { id },
    data: {
      ...nuevos,
      resueltoPrimerContacto: formData.get("resueltoPrimerContacto") === "on",
      seguimientoCumplido: formData.get("seguimientoCumplido") === "on" ? true : current.seguimientoCumplido ?? null,
      fechaCierre,
      tiempoCierreSeg,
    },
    include: { student: { select: { nombre: true } } },
  });

  // Solo se anota en la bitácora lo que realmente cambió.
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const cambios: string[] = [];
  const cmp = (campo: string, antes: string | number | null, despues: string | number | null) => {
    if ((antes ?? null) !== (despues ?? null)) cambios.push(`${campo}: ${antes ?? "—"} → ${despues ?? "—"}`);
  };
  cmp("Estado", current.estado, nuevos.estado);
  cmp("Responsable", current.responsable, nuevos.responsable);
  cmp("Tipo", current.tipo, nuevos.tipo);
  cmp("Tema", current.tema, nuevos.tema);
  cmp("Fecha", fmtDate(dia(current.fecha) ?? undefined), fmtDate(dia(nuevos.fecha) ?? undefined));
  cmp("Duración (min)", current.duracionMin, nuevos.duracionMin);
  cmp("Seguimiento comprometido", dia(current.fechaSeguimientoComprometido) ? fmtDate(dia(current.fechaSeguimientoComprometido)!) : null, dia(nuevos.fechaSeguimientoComprometido) ? fmtDate(dia(nuevos.fechaSeguimientoComprometido)!) : null);
  if ((current.observaciones ?? "") !== (nuevos.observaciones ?? "")) cambios.push(`Observaciones: ${recortar(nuevos.observaciones) || "(vacías)"}`);
  if ((current.acuerdos ?? "") !== (nuevos.acuerdos ?? "")) cambios.push(`Acuerdos: ${recortar(nuevos.acuerdos) || "(vacíos)"}`);
  if (cierraAhora) cambios.push(`Tiempo hasta el cierre (congelado): ${fmtSegundos(tiempoCierreSeg)}`);
  if (cambios.length) {
    const cerro = cierraAhora;
    await registrarBitacora({
      tipo: "atencion", accion: cerro ? "cerró" : "actualizó",
      titulo: `${cerro ? "Atención cerrada" : "Atención modificada"}: ${actualizada.tema} — ${actualizada.student.nombre} (${formatRut(current.studentRut)})`,
      detalle: cambios.join("\n"),
      actor: scope, studentRut: current.studentRut, studentNombre: actualizada.student.nombre,
    });
  }
  revalidar();
  return { ok: true };
}

/**
 * Eliminación lógica (soft delete) de un caso: queda marcado y desaparece de las listas, el panel y las alertas,
 * pero se puede restaurar desde Atenciones → Eliminadas. Requiere el permiso «eliminar».
 */
export async function deleteAtencion(id: string): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const sinPermiso = errorSinPermiso(scope, "eliminar");
  if (sinPermiso) return { ok: false, message: sinPermiso };
  const current = await prisma.atencion.findUnique({ where: { id }, include: { student: { select: { nombre: true } } } });
  if (!current || current.deletedAt) return { ok: true };
  await assertStudentAccess(scope, current.studentRut);
  await prisma.atencion.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: scope.nombre, deleteBatch: null } });
  await registrarBitacora({
    tipo: "atencion", accion: "eliminó",
    titulo: `Atención eliminada: ${current.tema} — ${current.student.nombre} (${formatRut(current.studentRut)})`,
    detalle: `${current.tipo} del ${fmtDate(current.fecha.toISOString())} · Responsable: ${current.responsable} · Estado: ${current.estado}\nSe puede restaurar desde Atenciones → Eliminadas.`,
    actor: scope, studentRut: current.studentRut, studentNombre: current.student.nombre,
  });
  revalidar();
  return { ok: true };
}

/** Revierte la eliminación de un caso que se eliminó por separado (el estudiante sigue activo). */
export async function restoreAtencion(id: string): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const sinPermiso = errorSinPermiso(scope, "eliminar");
  if (sinPermiso) return { ok: false, message: sinPermiso };
  const current = await prisma.atencion.findFirst({ where: { id, ...scope.atencionEliminadasWhere }, include: { student: { select: { nombre: true } } } });
  if (!current) return { ok: false, message: "Ese caso no está eliminado, no existe o su estudiante fue eliminado (restaura primero al estudiante)." };
  await prisma.atencion.update({ where: { id }, data: { deletedAt: null, deletedBy: null, deleteBatch: null } });
  await registrarBitacora({
    tipo: "atencion", accion: "restauró",
    titulo: `Atención restaurada: ${current.tema} — ${current.student.nombre} (${formatRut(current.studentRut)})`,
    detalle: `${current.tipo} del ${fmtDate(current.fecha.toISOString())} · Responsable: ${current.responsable} · Estado: ${current.estado}`,
    actor: scope, studentRut: current.studentRut, studentNombre: current.student.nombre,
  });
  revalidar();
  return { ok: true };
}
