// Excel del reporte: una hoja por tema, con la primera columna «Panel» para poder filtrar cuando el archivo trae varios paneles.
import { buildXlsx, type SheetSpec } from "@/lib/xlsx";
import { BLOQUES_INFO, type Reporte } from "@/lib/panel";
import { PANEL_BLOQUES } from "@/lib/permisos";

export async function buildExcel(r: Reporte): Promise<Buffer> {
  const sheets: SheetSpec[] = [];
  const fichas = r.secciones.filter((s) => s.ficha);
  if (fichas.length) {
    sheets.push({
      name: "Fichas",
      columns: [{ header: "Coordinador", width: 28 }, { header: "Correo", width: 30 }, { header: "Cuenta", width: 14 }, { header: "Carreras que atiende", width: 50 }, { header: "Permisos", width: 60 }, { header: "Bloques ocultos del panel", width: 40 }, { header: "Estudiantes", width: 13, type: "int" }, { header: "Atenciones", width: 12, type: "int" }],
      rows: fichas.map((s) => [s.ficha!.nombre, s.ficha!.email, s.ficha!.habilitado ? "Habilitada" : "Deshabilitada", s.ficha!.carreras.join(", ") || "Ninguna", s.ficha!.permisos.map((p) => `${p.label}: ${p.activo ? "sí" : "no"}`).join(" · "), s.ficha!.ocultos.join(", ") || "Ninguno", s.totalEstudiantes, s.totalAtenciones]),
    });
  }
  sheets.push({
    name: "Indicadores",
    columns: [{ header: "Panel", width: 34 }, { header: "Indicador", width: 32 }, { header: "Valor", width: 12 }, { header: "Detalle", width: 52 }, { header: "Qué mide", width: 60 }, { header: "Cómo se calcula", width: 80 }],
    rows: r.secciones.flatMap((s) => [
      [s.titulo, "Reparto por nivel de riesgo (alto / medio / sin riesgo)", `${s.riesgo.alto} / ${s.riesgo.medio} / ${s.riesgo.bajo}`, `${s.totalEstudiantes} estudiantes`, "Cuántos estudiantes hay en cada nivel de riesgo.", BLOQUES_INFO.riesgo.calculo],
      ...s.kpis.map((k) => [s.titulo, k.label, k.valor, k.detalle, BLOQUES_INFO[k.clave].que, BLOQUES_INFO[k.clave].calculo]),
    ]),
  });
  sheets.push({
    name: "Gráficos",
    columns: [{ header: "Panel", width: 34 }, { header: "Gráfico", width: 40 }, { header: "Categoría", width: 30 }, { header: "Valor", width: 10, type: "int" }, { header: "Detalle", width: 36 }, { header: "Qué muestra", width: 70 }],
    rows: r.secciones.flatMap((s) => s.graficos.flatMap((g) => g.filas.map((f) => [s.titulo, g.titulo, f.etiqueta, f.valor, f.texto, BLOQUES_INFO[g.clave].que]))),
  });
  sheets.push({
    name: "Estudiantes",
    columns: [{ header: "Panel", width: 34 }, { header: "Estudiante", width: 30 }, { header: "RUT", width: 14 }, { header: "Carrera", width: 32 }, { header: "Riesgo", width: 14 }, { header: "Materias", width: 10, type: "int" }, { header: "Atenciones", width: 11, type: "int" }, { header: "Motivos del riesgo", width: 80 }],
    rows: r.secciones.flatMap((s) => s.estudiantes.map((e) => [s.titulo, e.nombre, e.rut, e.carrera, e.riesgo, e.materias, e.atenciones, e.motivos])),
  });
  sheets.push({
    name: "Atenciones",
    columns: [{ header: "Panel", width: 34 }, { header: "Fecha", width: 12 }, { header: "Estudiante", width: 30 }, { header: "RUT", width: 14 }, { header: "Tipo", width: 14 }, { header: "Tema", width: 40 }, { header: "Duración (hh:mm:ss)", width: 18 }, { header: "Estado", width: 15 }, { header: "Responsable", width: 28 }, { header: "Fecha de cierre", width: 15 }, { header: "Tiempo hasta el cierre", width: 20 }],
    rows: r.secciones.flatMap((s) => s.atenciones.map((a) => [s.titulo, a.fecha, a.estudiante, a.rut, a.tipo, a.tema, a.duracion, a.estado, a.responsable, a.fechaCierre, a.tiempoCierre])),
  });
  const usados = new Set(r.secciones.flatMap((s) => s.kpis.map((k) => k.clave).concat(s.graficos.map((g) => g.clave))));
  sheets.push({
    name: "Qué mide cada bloque",
    columns: [{ header: "Bloque del panel", width: 40 }, { header: "Qué mide", width: 80 }, { header: "Cómo se calcula", width: 100 }],
    rows: PANEL_BLOQUES.filter((b) => usados.has(b.clave)).map((b) => [b.label, BLOQUES_INFO[b.clave].que, BLOQUES_INFO[b.clave].calculo]),
  });
  // Excel no admite tablas sin filas de datos: se deja una fila vacía.
  for (const sh of sheets) if (sh.rows.length === 0) sh.rows.push(sh.columns.map(() => ""));
  const blob = await buildXlsx(sheets);
  return Buffer.from(await blob.arrayBuffer());
}
