import { prisma } from "@/lib/prisma";

// ============================================================================
// Bitácora del administrador. Cada acción relevante (atención nueva o modificada,
// estudiante agregado, importación, cambios de cuentas y carreras…) deja una fila
// con quién, cuándo y qué. Solo el administrador la ve (/admin/bitacora).
// ============================================================================

export const BITACORA_TIPOS = [
  { value: "atencion", label: "Atenciones" },
  { value: "estudiante", label: "Estudiantes" },
  { value: "importacion", label: "Importaciones" },
  { value: "cuenta", label: "Cuentas" },
  { value: "carrera", label: "Carreras" },
  { value: "observacion", label: "Observaciones" },
] as const;

export type BitacoraTipo = (typeof BITACORA_TIPOS)[number]["value"];

export const bitacoraTipoLabel = (v: string) => BITACORA_TIPOS.find((t) => t.value === v)?.label ?? v;

export type BitacoraEntry = {
  tipo: BitacoraTipo;
  /** Verbo corto: creó, actualizó, eliminó, cerró, importó, observó… */
  accion: string;
  titulo: string;
  detalle?: string | null;
  actor: { nombre: string; email: string };
  studentRut?: string | null;
  studentNombre?: string | null;
};

const MAX_DETALLE = 1500;

/**
 * Registra un evento. NUNCA lanza: si la bitácora falla (por ejemplo, la tabla aún no
 * existe), la acción del usuario ya se hizo y no debe perderse ni mostrar un error.
 */
export async function registrarBitacora(e: BitacoraEntry): Promise<void> {
  try {
    await prisma.bitacora.create({
      data: {
        tipo: e.tipo,
        accion: e.accion,
        titulo: e.titulo.slice(0, 300),
        detalle: e.detalle ? e.detalle.slice(0, MAX_DETALLE) : null,
        actorNombre: e.actor.nombre,
        actorEmail: e.actor.email,
        studentRut: e.studentRut ?? null,
        studentNombre: e.studentNombre ?? null,
      },
    });
  } catch (err) {
    console.error("No se pudo registrar en la bitácora", err);
  }
}

/** Texto corto para observaciones largas dentro de un detalle. */
export const recortar = (t: string | null | undefined, n = 200) => {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};
