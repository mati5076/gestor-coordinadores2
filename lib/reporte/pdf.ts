// ============================================================================
// Generador de PDF sin dependencias (solo zlib de Node) con el FORMATO INACAP: tamaño carta, márgenes de 2,5 cm,
// portada con el fondo institucional, logotipo «inacap» arriba a la derecha en las demás páginas y franja roja al pie con el número de página.
// Fuente estándar Helvetica (WinAnsi). Dibuja: títulos, párrafos con ajuste de línea, tarjetas de indicadores,
// gráficos de barras horizontales y tablas con salto de página.
// ============================================================================
import { deflateSync } from "node:zlib";
import { BLOQUES_INFO, BLOQUES_NUEVOS_INFO, type Reporte, type PanelReporte } from "@/lib/panel";
import { PANEL_BLOQUES } from "@/lib/permisos";
import { PORTADA_JPG, LOGO_JPG, PORTADA_PX, LOGO_PX } from "@/lib/reporte/assets";

// Formato INACAP (medidas tomadas de la plantilla Word): carta 612×792 pt, márgenes de 2,5 cm.
const W = 612, H = 792, M = 70.9;
const TOP = 80;          // el contenido empieza bajo el logotipo del encabezado
const BOTTOM = 64;       // y termina sobre el pie de página
const PIE_TEXTO = "Seguimiento de Atención Estudiantil";
const LOGO_W = 116.3, LOGO_H = 31.4;        // tamaño del logotipo en el encabezado
const RED = [0.89, 0.02, 0.07], DARK = [0.17, 0.17, 0.17], GREY = [0.45, 0.45, 0.45], LIGHT = [0.95, 0.95, 0.95];
type RGB = number[];

// Anchos de Helvetica (1/1000 em) para ASCII 32–126.
const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BASE: Record<string, string> = { á:"a",é:"e",í:"i",ó:"o",ú:"u",ü:"u",ñ:"n",Á:"A",É:"E",Í:"I",Ó:"O",Ú:"U",Ü:"U",Ñ:"N" };
const CP1252: Record<string, number> = { "–":0x96,"—":0x97,"…":0x85,"•":0x95,"’":0x92,"‘":0x91,"“":0x93,"”":0x94,"€":0x80,"·":0xb7,"→":0x2d,"×":0xd7,"÷":0xf7,"°":0xb0,"¿":0xbf,"¡":0xa1 };

const code = (ch: string): number => {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c <= 126) return c;
  if (CP1252[ch] !== undefined) return CP1252[ch];
  if (c >= 0xa0 && c <= 0xff) return c;
  return 63;
};
const cw = (ch: string, bold: boolean) => {
  const c = code(ch);
  const base = c >= 32 && c <= 126 ? HW[c - 32] : BASE[ch] ? HW[BASE[ch].charCodeAt(0) - 32] : 556;
  return base * (bold ? 1.06 : 1);
};
export const textWidth = (t: string, size: number, bold = false) => ([...t].reduce((a, ch) => a + cw(ch, bold), 0) * size) / 1000;
const escPdf = (t: string) => [...t].map((ch) => { const c = code(ch); return c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 32 ? " " : "\\" + c.toString(8).padStart(3, "0"); }).join("");
const col = (c: RGB) => c.map((x) => x.toFixed(3)).join(" ");

function wrap(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? line + " " + word : word;
      if (textWidth(test, size, bold) <= width) { line = test; continue; }
      if (line) out.push(line);
      // palabra más larga que la línea: se corta
      let w = word;
      while (textWidth(w, size, bold) > width && w.length > 1) {
        let n = w.length - 1;
        while (n > 1 && textWidth(w.slice(0, n), size, bold) > width) n--;
        out.push(w.slice(0, n)); w = w.slice(n);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

class Doc {
  pages: string[] = [];
  cur = "";
  y = 0;
  constructor() { this.y = H - TOP; }
  /** La primera página es la portada (se dibuja con el fondo institucional y sin pie de página). */
  newPage() {
    this.pages.push(this.cur);
    this.cur = "";
    this.y = H - TOP;
  }
  need(h: number) { if (this.y - h < BOTTOM) this.newPage(); }
  /** Portada: título, subtítulo y datos del reporte sobre el fondo institucional. */
  portada(titulo: string[], subtitulo: string, datos: string[]) {
    let y = H - 292;
    for (const l of titulo) { this.text(M, y, l, 30, { bold: true, color: DARK }); y -= 36; }
    this.cur += `${col(RED)} rg ${M} ${(y + 12).toFixed(2)} 64 3.5 re f\n`;
    y -= 14;
    for (const l of wrap(subtitulo, W - 2 * M, 13).slice(0, 2)) { this.text(M, y, l, 13, { color: GREY }); y -= 18; }
    this.y = Math.min(y - 40, H - 392);
    for (const d of datos) {
      for (const l of wrap(d, W - 2 * M, 10).slice(0, 6)) { this.text(M, this.y, l, 10, { color: DARK }); this.y -= 14; }
      this.y -= 4;
    }
  }
  text(x: number, y: number, t: string, size: number, o: { bold?: boolean; color?: RGB } = {}) {
    this.cur += `BT /${o.bold ? "F2" : "F1"} ${size} Tf ${col(o.color ?? DARK)} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${escPdf(t)}) Tj ET\n`;
  }
  rect(x: number, y: number, w: number, h: number, fill: RGB, stroke?: RGB) {
    this.cur += `${col(fill)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f\n`;
    if (stroke) this.cur += `${col(stroke)} RG 0.5 w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S\n`;
  }
  h1(t: string) { this.need(40); this.rect(M, this.y - 30, W - 2 * M, 30, RED); this.text(M + 10, this.y - 20, t, 15, { bold: true, color: [1, 1, 1] }); this.y -= 44; }
  h2(t: string) { this.need(34); this.text(M, this.y - 12, t, 12.5, { bold: true, color: RED }); this.cur += `${col(RED)} RG 1 w ${M} ${(this.y - 18).toFixed(2)} m ${W - M} ${(this.y - 18).toFixed(2)} l S\n`; this.y -= 28; }
  p(t: string, o: { size?: number; bold?: boolean; color?: RGB; x?: number; gap?: number } = {}) {
    const size = o.size ?? 9.5, x = o.x ?? M;
    for (const l of wrap(t, W - M - x, size, o.bold)) { this.need(size + 4); this.text(x, this.y - size, l, size, o); this.y -= size + 3.5; }
    this.y -= o.gap ?? 3;
  }
  kpis(items: { label: string; valor: string; detalle: string }[]) {
    const cols = 3, gap = 8, w = (W - 2 * M - gap * (cols - 1)) / cols, h = 70;
    for (let i = 0; i < items.length; i += cols) {
      this.need(h + 10);
      items.slice(i, i + cols).forEach((k, j) => {
        const x = M + j * (w + gap);
        this.rect(x, this.y - h, w, h, LIGHT, [0.85, 0.85, 0.85]);
        this.rect(x, this.y - h, 3, h, RED);
        const lab = wrap(k.label, w - 20, 8.5, true)[0];
        this.text(x + 10, this.y - 15, lab, 8.5, { bold: true, color: GREY });
        this.text(x + 10, this.y - 40, k.valor, 20, { bold: true });
        const det = wrap(k.detalle, w - 20, 7.5);
        det.slice(0, 2).forEach((d, n) => this.text(x + 10, this.y - 54 - n * 9, d, 7.5, { color: GREY }));
      });
      this.y -= h + 10;
    }
  }
  bars(filas: { etiqueta: string; valor: number; texto: string }[]) {
    if (!filas.length) { this.p("Sin datos todavía.", { color: GREY }); return; }
    const max = Math.max(...filas.map((f) => f.valor), 1), lw = 150, bw = W - 2 * M - lw - 110;
    for (const f of filas) {
      this.need(18);
      this.text(M, this.y - 11, wrap(f.etiqueta, lw - 6, 9)[0], 9);
      this.rect(M + lw, this.y - 13, Math.max(2, (f.valor / max) * bw), 11, RED);
      this.text(M + lw + Math.max(2, (f.valor / max) * bw) + 6, this.y - 11, f.texto, 8.5, { color: GREY });
      this.y -= 18;
    }
    this.y -= 4;
  }
  table(head: string[], widths: number[], rows: string[][]) {
    const total = widths.reduce((a, b) => a + b, 0), k = (W - 2 * M) / total, ws = widths.map((x) => x * k), size = 7.8;
    const drawHead = () => {
      this.need(24);
      this.rect(M, this.y - 16, W - 2 * M, 16, DARK);
      let x = M;
      head.forEach((h, i) => { this.text(x + 4, this.y - 11, wrap(h, ws[i] - 6, 8, true)[0], 8, { bold: true, color: [1, 1, 1] }); x += ws[i]; });
      this.y -= 16;
    };
    drawHead();
    rows.forEach((r, ri) => {
      const cells = r.map((c, i) => wrap(c, ws[i] - 8, size));
      const h = Math.max(...cells.map((c) => c.length)) * (size + 2.5) + 6;
      if (this.y - h < BOTTOM) { this.newPage(); drawHead(); }
      if (ri % 2 === 0) this.rect(M, this.y - h, W - 2 * M, h, LIGHT);
      let x = M;
      cells.forEach((lines, i) => { lines.forEach((l, n) => this.text(x + 4, this.y - 3 - size - n * (size + 2.5), l, size)); x += ws[i]; });
      this.y -= h;
    });
    this.y -= 8;
  }
  build(): Buffer {
    const objs: Buffer[] = [];
    const add = (s: string | Buffer) => { objs.push(Buffer.isBuffer(s) ? s : Buffer.from(s, "latin1")); return objs.length; };
    add("<< /Type /Catalog /Pages 2 0 R >>");
    add(""); // 2: Pages (se completa abajo)
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4
    const jpg = (b64: string, [w, h]: readonly [number, number]) => {
      const data = Buffer.from(b64, "base64");
      return add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>\nstream\n`, "latin1"), data, Buffer.from("\nendstream", "latin1")]));
    };
    const imPortada = jpg(PORTADA_JPG, PORTADA_PX); // 5
    const imLogo = jpg(LOGO_JPG, LOGO_PX);          // 6
    const kids: number[] = [];
    this.pages.forEach((content, i) => {
      let body: string;
      if (i === 0) {
        // Portada: fondo institucional a página completa, sin encabezado ni pie.
        body = `q ${W} 0 0 ${H} 0 0 cm /Im1 Do Q\n` + content;
      } else {
        // Encabezado: logotipo a la derecha (misma posición que la plantilla). Pie: franja roja, nombre del sistema y número de página.
        const logoX = W - M - LOGO_W + 3, logoY = H - 22.3 - LOGO_H;
        const num = String(i + 1);
        body = content
          + `q ${LOGO_W} 0 0 ${LOGO_H} ${logoX.toFixed(2)} ${logoY.toFixed(2)} cm /Im2 Do Q\n`
          + `${col(RED)} rg 0 0 ${W} 21.4 re f\n`
          + `BT /F1 10 Tf ${col(DARK)} rg ${((W - textWidth(PIE_TEXTO, 10)) / 2).toFixed(2)} 44 Td (${escPdf(PIE_TEXTO)}) Tj ET\n`
          + `BT /F1 10 Tf ${col(DARK)} rg ${(W - M - textWidth(num, 10)).toFixed(2)} 30 Td (${escPdf(num)}) Tj ET\n`;
      }
      const z = deflateSync(Buffer.from(body, "latin1"));
      const cid = add(Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), z, Buffer.from("\nendstream", "latin1")]));
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 ${imPortada} 0 R /Im2 ${imLogo} 0 R >> >> /Contents ${cid} 0 R >>`));
    });
    objs[1] = Buffer.from(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`, "latin1");
    let out = Buffer.from("%PDF-1.4\n", "latin1");
    const offs: number[] = [];
    objs.forEach((o, i) => { offs.push(out.length); out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`, "latin1"), o, Buffer.from("\nendobj\n", "latin1")]); });
    const xref = out.length;
    out = Buffer.concat([out, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`, "latin1")]);
    return out;
  }
}

const MAX_FILAS = 40;

function seccion(d: Doc, s: PanelReporte) {
  d.h1(s.titulo);
  d.p(s.alcance, { color: GREY });
  if (s.ficha) {
    d.h2("Datos de la cuenta");
    d.p(`Nombre: ${s.ficha.nombre} (${s.ficha.rol})`, { bold: true, gap: 0 });
    d.p(`Correo: ${s.ficha.email} · Cuenta ${s.ficha.habilitado ? "habilitada" : "deshabilitada"}`, { gap: 0 });
    d.p(`Carreras que atiende: ${s.ficha.carreras.length ? s.ficha.carreras.join(", ") : "ninguna asignada"}`, { gap: 0 });
    d.p(`Permisos: ${s.ficha.permisos.map((p) => `${p.label}: ${p.activo ? "sí" : "no"}`).join(" · ")}`, { gap: 0 });
    if (s.ficha.ocultos.length) d.p(`Bloques del panel ocultos para esta persona (no se incluyen abajo): ${s.ficha.ocultos.join(", ")}`, { gap: 4 });
  }
  d.h2("Indicadores");
  d.p(`${s.totalEstudiantes} estudiantes · ${s.totalAtenciones} atenciones consideradas · Riesgo: ${s.riesgo.alto} alto, ${s.riesgo.medio} medio, ${s.riesgo.bajo} sin riesgo.`, { color: GREY });
  if (s.kpis.length) d.kpis(s.kpis); else d.p("No hay indicadores habilitados en este panel.", { color: GREY });
  if (s.carreras.length) {
    d.h2("Carreras con más atenciones");
    d.p("Las carreras cuyos estudiantes concentran más atenciones", { color: GREY, size: 8.5 });
    d.bars(s.carreras);
  }
  d.h2("Atenciones por mes");
  d.p("Atenciones registradas frente a casos cerrados · últimos 6 meses (el mes en curso está incompleto)", { color: GREY, size: 8.5 });
  d.table(["Mes", "Registradas", "Cerradas"], [40, 30, 30], s.serieMensual.map((m) => [m.mes, String(m.registradas), String(m.cerradas)]));
  d.h2("Riesgo de los estudiantes");
  d.bars([
    { etiqueta: "Riesgo alto", valor: s.riesgo.alto, texto: String(s.riesgo.alto) },
    { etiqueta: "Riesgo medio", valor: s.riesgo.medio, texto: String(s.riesgo.medio) },
    { etiqueta: "Sin riesgo", valor: s.riesgo.bajo, texto: String(s.riesgo.bajo) },
  ]);
  for (const g of s.graficos) {
    d.h2(g.titulo);
    d.p(g.descripcion + (g.nota ? ` · ${g.nota}` : ""), { color: GREY, size: 8.5 });
    d.bars(g.filas);
  }
  d.h2(`Próximos seguimientos (${s.seguimientos.length})`);
  if (s.seguimientos.length) d.table(["Fecha", "Estudiante", "Tema", "Cuándo"], [14, 30, 32, 24], s.seguimientos.map((x) => [x.fecha, x.estudiante, x.tema, x.cuando]));
  else d.p("No hay seguimientos comprometidos pendientes.", { color: GREY });
  const enRiesgo = s.estudiantes.filter((e) => e.riesgo !== "Sin riesgo");
  d.h2(`Estudiantes en riesgo (${enRiesgo.length})`);
  if (enRiesgo.length) {
    d.table(["Estudiante", "RUT", "Carrera", "Riesgo", "Motivos"], [22, 13, 20, 11, 44], enRiesgo.slice(0, MAX_FILAS).map((e) => [e.nombre, e.rut, e.carrera, e.riesgo, e.motivos]));
    if (enRiesgo.length > MAX_FILAS) d.p(`Se muestran ${MAX_FILAS} de ${enRiesgo.length} estudiantes en riesgo. La lista completa está en el módulo Estudiantes.`, { color: GREY, size: 8 });
  } else d.p("No hay estudiantes en riesgo.", { color: GREY });
  d.h2(`Atenciones recientes (${s.atenciones.length})`);
  if (s.atenciones.length) {
    d.table(["Fecha", "Estudiante", "Tipo", "Tema", "Duración", "Estado"], [10, 24, 11, 31, 10, 14], s.atenciones.slice(0, MAX_FILAS).map((a) => [a.fecha, a.estudiante, a.tipo, a.tema, a.duracion, a.estado]));
    if (s.atenciones.length > MAX_FILAS) d.p(`Se muestran las ${MAX_FILAS} más recientes de ${s.atenciones.length}. El detalle completo está en el módulo Atenciones.`, { color: GREY, size: 8 });
  } else d.p("Sin atenciones registradas.", { color: GREY });
}

export function buildPdf(r: Reporte): Buffer {
  const d = new Doc();
  // Portada con el fondo institucional INACAP.
  const nombres = r.secciones.map((x) => x.titulo);
  d.portada(
    ["Reporte del", "Panel general"],
    "Seguimiento de atención estudiantil",
    [
      `Generado el ${r.generado} por ${r.generadoPor}.`,
      `Contiene ${r.secciones.length === 1 ? "1 panel" : `${r.secciones.length} paneles`}: ${nombres.slice(0, 4).join("; ")}${nombres.length > 4 ? `; y ${nombres.length - 4} más` : ""}.`,
    ],
  );
  d.newPage();
  d.h1("¿Qué muestra cada bloque del panel?");
  d.p("Esta guía explica qué mide cada indicador y gráfico, y cómo se calcula.", { color: GREY });
  const usados = new Set(r.secciones.flatMap((s) => s.kpis.map((k) => k.clave).concat(s.graficos.map((g) => g.clave))));
  for (const b of PANEL_BLOQUES.filter((b) => usados.has(b.clave))) {
    d.p(b.label, { bold: true, gap: 0 });
    d.p(`Qué mide: ${BLOQUES_INFO[b.clave].que}`, { gap: 0, x: M + 8, size: 8.8 });
    d.p(`Cómo se calcula: ${BLOQUES_INFO[b.clave].calculo}`, { x: M + 8, size: 8.8, gap: 5 });
  }
  d.h2("Elementos nuevos del panel");
  const hayCarreras = r.secciones.some((s) => s.carreras.length > 0);
  for (const b of BLOQUES_NUEVOS_INFO.filter((b) => b.clave !== "carreras" || hayCarreras)) {
    d.p(b.titulo, { bold: true, gap: 0 });
    d.p(`Qué mide: ${b.que}`, { gap: 0, x: M + 8, size: 8.8 });
    d.p(`Cómo se calcula: ${b.calculo}`, { x: M + 8, size: 8.8, gap: 5 });
  }
  for (const s of r.secciones) { d.newPage(); seccion(d, s); }
  d.pages.push(d.cur);
  return d.build();
}
