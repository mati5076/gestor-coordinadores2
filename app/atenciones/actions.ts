"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireScope, assertStudentAccess, type Scope } from "@/lib/scope";
import { coordinadoresDeAtencion } from "@/lib/coordinadores";
import { coordinadoresDeCarrera } from "@/lib/logic";

export type AtencionActionResult = { ok: boolean; message?: string };

function parseDate(v: FormDataEntryValue | null) {
  return v ? new Date(String(v)) : null;
}

/** El responsable debe ser un coordinador de la carrera del estudiante (o el valor que la atención ya tenía). */
async function validarResponsable(scope: Scope, studentId: string, responsable: string, actual?: string): Promise<string | null> {
  if (!responsable) return "Selecciona el responsable de la atención.";
  if (actual !== undefined && responsable === actual) return null;
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { carrera: true } });
  const eligibles = coordinadoresDeCarrera(await coordinadoresDeAtencion(scope), student?.carrera);
  return eligibles.includes(responsable) ? null : "Ese coordinador no atiende la carrera del estudiante.";
}

const revalidar = () => {
  revalidatePath("/atenciones");
  revalidatePath("/");
  revalidatePath("/estudiantes");
  revalidatePath("/alertas");
};

export async function createAtencion(formData: FormData): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const studentId = String(formData.get("studentId"));
  await assertStudentAccess(scope, studentId);
  // Un coordinador siempre queda como responsable de lo que registra (no se confía en lo que envíe el navegador).
  const responsable = scope.isAdmin ? String(formData.get("responsable") || "").trim() : scope.nombre;
  const err = scope.isAdmin ? await validarResponsable(scope, studentId, responsable) : null;
  if (err) return { ok: false, message: err };

  const estado = String(formData.get("estado"));
  await prisma.atencion.create({
    data: {
      studentId,
      fecha: new Date(String(formData.get("fecha"))),
      responsable,
      tipo: String(formData.get("tipo")),
      tema: String(formData.get("tema")),
      duracionMin: Number(formData.get("duracionMin") || 0),
      observaciones: String(formData.get("observaciones") || "") || null,
      acuerdos: String(formData.get("acuerdos") || "") || null,
      estado,
      resueltoPrimerContacto: formData.get("resueltoPrimerContacto") === "on",
      fechaSeguimientoComprometido: parseDate(formData.get("fechaSeguimientoComprometido")),
      fechaCierre: estado === "cerrado" ? new Date() : null,
    },
  });
  revalidar();
  return { ok: true };
}

export async function updateAtencion(id: string, formData: FormData): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const current = await prisma.atencion.findUnique({ where: { id } });
  if (!current) return { ok: false, message: "La atención ya no existe." };
  await assertStudentAccess(scope, current.studentId);
  // Un coordinador no puede reasignar la atención a otra persona: se conserva el responsable actual.
  const responsable = scope.isAdmin ? String(formData.get("responsable") || "").trim() : current.responsable;
  const err = scope.isAdmin ? await validarResponsable(scope, current.studentId, responsable, current.responsable) : null;
  if (err) return { ok: false, message: err };

  const estado = String(formData.get("estado"));
  await prisma.atencion.update({
    where: { id },
    data: {
      fecha: new Date(String(formData.get("fecha"))),
      responsable,
      tipo: String(formData.get("tipo")),
      tema: String(formData.get("tema")),
      duracionMin: Number(formData.get("duracionMin") || 0),
      observaciones: String(formData.get("observaciones") || "") || null,
      acuerdos: String(formData.get("acuerdos") || "") || null,
      estado,
      resueltoPrimerContacto: formData.get("resueltoPrimerContacto") === "on",
      fechaSeguimientoComprometido: parseDate(formData.get("fechaSeguimientoComprometido")),
      seguimientoCumplido: formData.get("seguimientoCumplido") === "on" ? true : current.seguimientoCumplido ?? null,
      fechaCierre: estado === "cerrado" ? current.fechaCierre ?? new Date() : null,
    },
  });
  revalidar();
  return { ok: true };
}

export async function deleteAtencion(id: string): Promise<AtencionActionResult> {
  const scope = await requireScope();
  const current = await prisma.atencion.findUnique({ where: { id }, select: { studentId: true } });
  if (!current) return { ok: true };
  await assertStudentAccess(scope, current.studentId);
  await prisma.atencion.delete({ where: { id } });
  revalidar();
  return { ok: true };
}
