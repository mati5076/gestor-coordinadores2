import type { Prisma } from "@prisma/client";
import type { StudentDTO, AtencionDTO, MateriaDTO } from "@/lib/logic";

// Conversión de filas de Prisma a los DTO de lib/logic.ts (fechas como "YYYY-MM-DD").
// Estaba repetida en cada página; ahora vive aquí.

/** Siempre que se lean estudiantes para calcular riesgo hay que incluir sus materias. */
export const withMaterias = { materias: { orderBy: { createdAt: "asc" as const } } };

export type StudentWithMaterias = Prisma.StudentGetPayload<{ include: typeof withMaterias }>;
type AtencionRow = Prisma.AtencionGetPayload<{}>;

export const toMateriaDTO = (m: StudentWithMaterias["materias"][number]): MateriaDTO => ({
  id: m.id,
  nombre: m.nombre,
  modalidad: m.modalidad,
  asistenciaMinima: m.asistenciaMinima,
  asistencia: m.asistencia,
  rendimiento: m.rendimiento as MateriaDTO["rendimiento"],
  evaluacionesPerdidas: m.evaluacionesPerdidas,
});

export const toStudentDTO = (s: StudentWithMaterias): StudentDTO => ({
  rut: s.rut,
  nombre: s.nombre,
  matricula: s.matricula,
  carrera: s.carrera,
  email: s.email,
  telefono: s.telefono,
  riesgoManual: s.riesgoManual as StudentDTO["riesgoManual"],
  abandono: s.abandono,
  materias: s.materias.map(toMateriaDTO),
});

export const toAtencionDTO = (a: AtencionRow): AtencionDTO => ({
  ...a,
  estado: a.estado as AtencionDTO["estado"],
  fecha: a.fecha.toISOString().slice(0, 10),
  fechaSeguimientoComprometido: a.fechaSeguimientoComprometido?.toISOString().slice(0, 10) ?? null,
  fechaCierre: a.fechaCierre?.toISOString().slice(0, 10) ?? null,
  updatedAt: a.updatedAt.toISOString().slice(0, 10),
});
