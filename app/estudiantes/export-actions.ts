"use server";
import { requireScope, errorSinPermiso } from "@/lib/scope";
import { datosDelAlcance } from "@/lib/alcance-datos";
import type { AtencionRow } from "@/components/StudentExport";

/** Atenciones para la exportación a Excel. Se piden solo al exportar, para no enviarlas en cada carga de la página. */
export async function atencionesParaExportar(): Promise<AtencionRow[]> {
  const scope = await requireScope();
  const sinPermiso = errorSinPermiso(scope, "exportar");
  if (sinPermiso) throw new Error(sinPermiso);
  const { todas } = await datosDelAlcance(scope);
  return todas.map((a) => ({
    studentRut: a.studentRut, fecha: a.fecha, responsable: a.responsable, tipo: a.tipo, tema: a.tema,
    duracionMin: a.duracionMin, estado: a.estado, resueltoPrimerContacto: a.resueltoPrimerContacto,
    fechaSeguimientoComprometido: a.fechaSeguimientoComprometido ?? null,
    fechaCierre: a.fechaCierre ?? null, tiempoCierreSeg: a.tiempoCierreSeg, observaciones: a.observaciones ?? null, acuerdos: a.acuerdos ?? null,
  }));
}
