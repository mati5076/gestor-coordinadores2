"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { MODALIDADES } from "@/lib/logic";
import { requireScope, assertStudentAccess, carrerasDisponibles } from "@/lib/scope";

export type StudentActionResult = { ok: boolean; message?: string };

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
    nombre: String(formData.get("nombre") || "").trim(),
    matricula: String(formData.get("matricula") || "").trim(),
    carrera: String(formData.get("carrera") || "").trim(),
    email: String(formData.get("email") || "").trim() || null,
    telefono: String(formData.get("telefono") || "").trim() || null,
    riesgoManual: (String(formData.get("riesgoManual") || "") || null) as string | null,
    abandono: formData.get("abandono") === "on",
  };
}

const revalidar = (id?: string) => {
  revalidatePath("/estudiantes");
  if (id) revalidatePath(`/estudiantes/${id}`);
  revalidatePath("/");
  revalidatePath("/alertas");
  revalidatePath("/atenciones");
};

const dupMatricula = (e: unknown) => (e as { code?: string })?.code === "P2002";

// Server Actions: se llaman directamente desde el <form action={...}> en el
// cliente. Next.js se encarga del viaje red -> servidor, sin que tengas que
// escribir un endpoint /api a mano.

export async function createStudent(formData: FormData): Promise<StudentActionResult> {
  const scope = await requireScope();
  const d = parseStudent(formData);
  if (!d.nombre || !d.matricula) return { ok: false, message: "Nombre y matrícula son obligatorios." };
  if (!d.carrera) return { ok: false, message: "Selecciona la carrera." };
  if (!(await carrerasDisponibles(scope)).includes(d.carrera)) return { ok: false, message: "No puedes registrar estudiantes de esa carrera." };
  const parsed = parseMaterias(formData.get("materias"));
  if ("error" in parsed) return { ok: false, message: parsed.error };

  try {
    await prisma.student.create({
      data: { ...d, materias: { create: parsed.materias.map(({ id: _id, ...m }) => m) } },
    });
  } catch (e) {
    if (dupMatricula(e)) return { ok: false, message: `Ya existe un estudiante con la matrícula ${d.matricula}.` };
    throw e;
  }
  revalidar();
  return { ok: true };
}

export async function updateStudent(id: string, formData: FormData): Promise<StudentActionResult> {
  const scope = await requireScope();
  await assertStudentAccess(scope, id);
  const d = parseStudent(formData);
  if (!d.nombre || !d.matricula) return { ok: false, message: "Nombre y matrícula son obligatorios." };
  if (!d.carrera) return { ok: false, message: "Selecciona la carrera." };
  const actual = await prisma.student.findUnique({ where: { id }, select: { carrera: true } });
  // Se puede conservar la carrera que ya tenía; para cambiarla debe ser una que el usuario pueda atender.
  if (d.carrera !== actual?.carrera && !(await carrerasDisponibles(scope)).includes(d.carrera)) {
    return { ok: false, message: "No puedes mover al estudiante a esa carrera." };
  }
  const parsed = parseMaterias(formData.get("materias"));
  if ("error" in parsed) return { ok: false, message: parsed.error };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.student.update({ where: { id }, data: d });

      // Sincroniza las materias: las que ya no vienen se borran, las que traen id se actualizan, las demás se crean.
      const existentes = new Set((await tx.materia.findMany({ where: { studentId: id }, select: { id: true } })).map((m) => m.id));
      const conservar = new Set(parsed.materias.filter((m) => m.id && existentes.has(m.id)).map((m) => m.id as string));
      await tx.materia.deleteMany({ where: { studentId: id, id: { notIn: [...conservar] } } });
      for (const { id: mid, ...m } of parsed.materias) {
        if (mid && conservar.has(mid)) await tx.materia.update({ where: { id: mid }, data: m });
        else await tx.materia.create({ data: { ...m, studentId: id } });
      }
    });
  } catch (e) {
    if (dupMatricula(e)) return { ok: false, message: "Esa matrícula o una de las materias ya existe para este estudiante." };
    throw e;
  }
  revalidar(id);
  return { ok: true };
}

export async function deleteStudent(id: string): Promise<StudentActionResult> {
  const scope = await requireScope();
  await assertStudentAccess(scope, id);
  await prisma.student.delete({ where: { id } });
  revalidar();
  return { ok: true };
}
