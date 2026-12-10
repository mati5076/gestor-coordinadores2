"use server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/session";
import { registrarBitacora } from "@/lib/bitacora";
import { normalizeRut, formatRut } from "@/lib/rut";
import { revalidatePath } from "@/lib/revalidar";

export type ObservacionResult = { ok: boolean; message?: string };

/** El administrador deja una observación manual en la bitácora (opcionalmente ligada a un estudiante por su RUT). */
export async function agregarObservacionAction(formData: FormData): Promise<ObservacionResult> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };

  const texto = String(formData.get("texto") || "").trim();
  if (!texto) return { ok: false, message: "Escribe la observación." };
  if (texto.length > 1500) return { ok: false, message: "La observación es demasiado larga (máx. 1.500 caracteres)." };

  let studentRut: string | null = null;
  let studentNombre: string | null = null;
  const rutRaw = String(formData.get("rut") || "").trim();
  if (rutRaw) {
    const rut = normalizeRut(rutRaw);
    if (!rut) return { ok: false, message: "El RUT no es válido (revisa el dígito verificador)." };
    const s = await prisma.student.findUnique({ where: { rut }, select: { nombre: true } });
    if (!s) return { ok: false, message: `No hay un estudiante con el RUT ${formatRut(rut)}.` };
    studentRut = rut;
    studentNombre = s.nombre;
  }

  await registrarBitacora({
    tipo: "observacion", accion: "observó",
    titulo: studentNombre ? `Observación sobre ${studentNombre} (${formatRut(studentRut)})` : "Observación del administrador",
    detalle: texto, actor: admin, studentRut, studentNombre,
  });
  revalidatePath("/admin/bitacora");
  return { ok: true };
}
