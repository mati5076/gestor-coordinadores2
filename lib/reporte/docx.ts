// ============================================================================
// Generador de Word (.docx) sin dependencias nuevas: un .docx es un zip con XML (se arma con JSZip, que el proyecto ya usa).
// ============================================================================
import JSZip from "jszip";
import { BLOQUES_INFO, type Reporte, type PanelReporte } from "@/lib/panel";
import { PANEL_BLOQUES } from "@/lib/permisos";

const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const RED = "E30613", DARK = "2B2B2B", GREY = "6B6B6B";

type RunOpt = { b?: boolean; color?: string; size?: number };
const run = (t: string, o: RunOpt = {}) => `<w:r><w:rPr>${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}${o.size ? `<w:sz w:val="${o.size * 2}"/>` : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (inner: string, o: { style?: string; after?: number; pageBreak?: boolean } = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}${o.pageBreak ? "<w:pageBreakBefore/>" : ""}<w:spacing w:after="${o.after ?? 100}"/></w:pPr>${inner}</w:p>`;
const h1 = (t: string, pageBreak = false) => para(run(t), { style: "Heading1", pageBreak });
const h2 = (t: string) => para(run(t), { style: "Heading2" });
const p = (t: string, o: RunOpt = {}) => para(run(t, o));
/** «Etiqueta: valor» con la etiqueta en negrita. */
const kv = (k: string, v: string) => para(run(k + ": ", { b: true }) + run(v), { after: 40 });

function table(head: string[], widths: number[], rows: string[][]): string {
  const total = widths.reduce((a, b) => a + b, 0), W = 9900; // ancho útil en twips (hoja A4 con márgenes de 1,2 cm)
  const w = widths.map((x) => Math.round((x / total) * W));
  const cell = (t: string, i: number, hd: boolean, shade?: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${hd ? `<w:shd w:val="clear" w:color="auto" w:fill="${DARK}"/>` : shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ""}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${run(t, { b: hd, color: hd ? "FFFFFF" : undefined, size: 8.5 })}</w:p></w:tc>`;
  const borders = ["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join("")}</w:tblGrid>` +
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>${head.map((h, i) => cell(h, i, true)).join("")}</w:tr>` +
    rows.map((r, ri) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, i, false, ri % 2 ? "F5F5F5" : undefined)).join("")}</w:tr>`).join("") +
    `</w:tbl>` + para("", { after: 120 });
}

const bar = (v: number, max: number) => "█".repeat(Math.max(v > 0 ? 1 : 0, Math.round((v / Math.max(max, 1)) * 24)));
const MAX_FILAS = 60;

function seccion(s: PanelReporte, first: boolean): string {
  let x = h1(s.titulo, !first);
  x += p(s.alcance, { color: GREY });
  if (s.ficha) {
    x += h2("Datos del coordinador");
    x += kv("Nombre", s.ficha.nombre) + kv("Correo", s.ficha.email) + kv("Cuenta", s.ficha.habilitado ? "habilitada" : "deshabilitada");
    x += kv("Carreras que atiende", s.ficha.carreras.length ? s.ficha.carreras.join(", ") : "ninguna asignada");
    x += kv("Permisos", s.ficha.permisos.map((q) => `${q.label}: ${q.activo ? "sí" : "no"}`).join(" · "));
    if (s.ficha.ocultos.length) x += kv("Bloques del panel ocultos (no se incluyen abajo)", s.ficha.ocultos.join(", "));
  }
  x += h2("Indicadores");
  x += p(`${s.totalEstudiantes} estudiantes · ${s.totalAtenciones} atenciones consideradas · Riesgo: ${s.riesgo.alto} alto, ${s.riesgo.medio} medio, ${s.riesgo.bajo} sin riesgo.`, { color: GREY });
  x += s.kpis.length ? table(["Indicador", "Valor", "Detalle"], [30, 15, 55], s.kpis.map((k) => [k.label, k.valor, k.detalle])) : p("No hay indicadores habilitados en este panel.", { color: GREY });
  for (const g of s.graficos) {
    x += h2(g.titulo);
    x += p(g.descripcion + (g.nota ? ` · ${g.nota}` : ""), { color: GREY });
    const max = Math.max(...g.filas.map((f) => f.valor), 1);
    x += g.filas.length ? table(["Categoría", "Gráfico", "Valor"], [28, 42, 30], g.filas.map((f) => [f.etiqueta, bar(f.valor, max), f.texto])) : p("Sin datos todavía.", { color: GREY });
  }
  const enRiesgo = s.estudiantes.filter((e) => e.riesgo !== "Sin riesgo");
  x += h2(`Estudiantes en riesgo (${enRiesgo.length})`);
  x += enRiesgo.length ? table(["Estudiante", "RUT", "Carrera", "Riesgo", "Motivos"], [22, 12, 20, 11, 45], enRiesgo.slice(0, MAX_FILAS).map((e) => [e.nombre, e.rut, e.carrera, e.riesgo, e.motivos])) : p("No hay estudiantes en riesgo.", { color: GREY });
  if (enRiesgo.length > MAX_FILAS) x += p(`Se muestran ${MAX_FILAS} de ${enRiesgo.length}. La lista completa está en el archivo Excel.`, { color: GREY, size: 8.5 });
  x += h2(`Últimas atenciones (${s.atenciones.length})`);
  x += s.atenciones.length ? table(["Fecha", "Estudiante", "Tipo", "Tema", "Duración", "Estado"], [10, 23, 11, 31, 10, 15], s.atenciones.slice(0, MAX_FILAS).map((a) => [a.fecha, a.estudiante, a.tipo, a.tema, a.duracion, a.estado])) : p("Sin atenciones registradas.", { color: GREY });
  if (s.atenciones.length > MAX_FILAS) x += p(`Se muestran las ${MAX_FILAS} más recientes de ${s.atenciones.length}. El detalle completo está en el archivo Excel.`, { color: GREY, size: 8.5 });
  return x;
}

export async function buildDocx(r: Reporte): Promise<Buffer> {
  const usados = new Set(r.secciones.flatMap((s) => s.kpis.map((k) => k.clave).concat(s.graficos.map((g) => g.clave))));
  let body = para(run("Reporte del Panel general", { b: true, color: RED, size: 22 }), { after: 60 });
  body += p(`Generado el ${r.generado} por ${r.generadoPor}.`, { color: GREY });
  body += p(`Contiene ${r.secciones.length === 1 ? "1 panel" : `${r.secciones.length} paneles`}: ${r.secciones.map((s) => s.titulo).join("; ")}.`);
  body += h2("¿Qué muestra cada bloque del panel?");
  body += table(["Bloque", "Qué mide", "Cómo se calcula"], [20, 34, 46], PANEL_BLOQUES.filter((b) => usados.has(b.clave)).map((b) => [b.label, BLOQUES_INFO[b.clave].que, BLOQUES_INFO[b.clave].calculo]));
  r.secciones.forEach((s) => { body += seccion(s, false); });

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const zip = new JSZip();
  zip.file("[Content_Types].xml", HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  zip.file("_rels/.rels", HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/_rels/document.xml.rels", HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file("word/styles.xml", HEAD + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:color w:val="${DARK}"/></w:rPr></w:rPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${RED}"/><w:sz w:val="40"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${DARK}"/><w:sz w:val="28"/></w:rPr></w:style></w:styles>`);
  zip.file("word/document.xml", HEAD + `<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
