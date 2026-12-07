import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { requireScope } from "@/lib/scope";
import { buildPanelReporte, listarCoordinadores, type Reporte } from "@/lib/panel";
import { buildPdf } from "@/lib/reporte/pdf";
import { registrarBitacora } from "@/lib/bitacora";
import { fmtDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// El reporte del panel solo se entrega en PDF (con el formato institucional INACAP).
const PDF = { mime: "application/pdf", ext: "pdf" } as const;

const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "coordinador";

/**
 * GET /api/reportes/panel?coordinador=<id> | global | todos   (solo administrador; siempre devuelve un PDF con formato INACAP)
 *  · <id>   → ficha de esa cuenta (coordinador o administrador) con su panel general (tal como lo ve).
 *  · global → panel general de todos.
 *  · todos  → panel global + la ficha con el panel de CADA cuenta habilitada (coordinadores y administradores), en un solo archivo.
 */
export async function GET(req: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Solo el administrador puede descargar reportes." }, { status: 403 });
  const formato = req.nextUrl.searchParams.get("formato");
  if (formato && formato !== "pdf") return NextResponse.json({ error: "Los reportes solo se descargan en PDF." }, { status: 400 });
  const quien = req.nextUrl.searchParams.get("coordinador") || "global";

  const scope = await requireScope();
  const coordinadores = await listarCoordinadores();
  let secciones: Reporte["secciones"];
  let nombreBase: string;
  if (quien === "global") {
    secciones = [await buildPanelReporte(scope, null)];
    nombreBase = "panel-general-todos";
  } else if (quien === "todos") {
    secciones = [await buildPanelReporte(scope, null)];
    for (const c of coordinadores.filter((c) => c.habilitado)) secciones.push(await buildPanelReporte(scope, c));
    nombreBase = "panel-general-y-fichas-coordinadores";
  } else {
    const c = coordinadores.find((x) => x.id === quien);
    if (!c) return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
    secciones = [await buildPanelReporte(scope, c)];
    nombreBase = `ficha-${slug(c.nombre)}`;
  }

  const reporte: Reporte = { generado: fmtDateTime(new Date()), generadoPor: scope.nombre, secciones };
  const body = buildPdf(reporte);

  await registrarBitacora({
    tipo: "observacion", accion: "descargó",
    titulo: `Reporte descargado (PDF): ${secciones.map((s) => s.titulo).join("; ").slice(0, 200)}`,
    actor: scope,
  });

  const fecha = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": PDF.mime,
      "Content-Disposition": `attachment; filename="${nombreBase}-${fecha}.${PDF.ext}"`,
      "Cache-Control": "no-store",
    },
  });
}
