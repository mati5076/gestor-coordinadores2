// ============================================================================
// Generador de PDF sin dependencias (solo zlib de Node). Fuente estándar Helvetica (WinAnsi), A4 vertical.
// Dibuja: títulos, párrafos con ajuste de línea, tarjetas de indicadores, gráficos de barras horizontales y tablas con salto de página.
// ============================================================================
import { deflateSync } from "node:zlib";
import { BLOQUES_INFO, type Reporte, type PanelReporte } from "@/lib/panel";
import { PANEL_BLOQUES } from "@/lib/permisos";

const W = 595.28, H = 841.89, M = 40;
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
  footer: string;
  constructor(footer: string) { this.footer = footer; this.newPage(); }
  newPage() {
    if (this.cur) this.pages.push(this.cur);
    this.cur = "";
    this.y = H - M;
  }
  need(h: number) { if (this.y - h < M + 14) this.newPage(); }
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
    const cols = 3, gap = 10, w = (W - 2 * M - gap * (cols - 1)) / cols, h = 70;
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
      if (this.y - h < M + 14) { this.newPage(); drawHead(); }
      if (ri % 2 === 0) this.rect(M, this.y - h, W - 2 * M, h, LIGHT);
      let x = M;
      cells.forEach((lines, i) => { lines.forEach((l, n) => this.text(x + 4, this.y - 3 - size - n * (size + 2.5), l, size)); x += ws[i]; });
      this.y -= h;
    });
    this.y -= 8;
  }
  build(): Buffer {
    this.pages.push(this.cur);
    const objs: Buffer[] = [];
    const add = (s: string | Buffer) => { objs.push(Buffer.isBuffer(s) ? s : Buffer.from(s, "latin1")); return objs.length; };
    add("<< /Type /Catalog /Pages 2 0 R >>");
    add(""); // 2: Pages (se completa abajo)
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4
    const kids: number[] = [];
    this.pages.forEach((content, i) => {
      const foot = `${this.footer}   ·   Página ${i + 1} de ${this.pages.length}`;
      const body = content + `BT /F1 7.5 Tf ${col(GREY)} rg ${M} 24 Td (${escPdf(foot)}) Tj ET\n`;
      const z = deflateSync(Buffer.from(body, "latin1"));
      const cid = add(Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), z, Buffer.from("\nendstream", "latin1")]));
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`));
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
    d.h2("Datos del coordinador");
    d.p(`Nombre: ${s.ficha.nombre}`, { bold: true, gap: 0 });
    d.p(`Correo: ${s.ficha.email} · Cuenta ${s.ficha.habilitado ? "habilitada" : "deshabilitada"}`, { gap: 0 });
    d.p(`Carreras que atiende: ${s.ficha.carreras.length ? s.ficha.carreras.join(", ") : "ninguna asignada"}`, { gap: 0 });
    d.p(`Permisos: ${s.ficha.permisos.map((p) => `${p.label}: ${p.activo ? "sí" : "no"}`).join(" · ")}`, { gap: 0 });
    if (s.ficha.ocultos.length) d.p(`Bloques del panel ocultos para esta persona (no se incluyen abajo): ${s.ficha.ocultos.join(", ")}`, { gap: 4 });
  }
  d.h2("Indicadores");
  d.p(`${s.totalEstudiantes} estudiantes · ${s.totalAtenciones} atenciones consideradas · Riesgo: ${s.riesgo.alto} alto, ${s.riesgo.medio} medio, ${s.riesgo.bajo} sin riesgo.`, { color: GREY });
  if (s.kpis.length) d.kpis(s.kpis); else d.p("No hay indicadores habilitados en este panel.", { color: GREY });
  for (const g of s.graficos) {
    d.h2(g.titulo);
    d.p(g.descripcion + (g.nota ? ` · ${g.nota}` : ""), { color: GREY, size: 8.5 });
    d.bars(g.filas);
  }
  const enRiesgo = s.estudiantes.filter((e) => e.riesgo !== "Sin riesgo");
  d.h2(`Estudiantes en riesgo (${enRiesgo.length})`);
  if (enRiesgo.length) {
    d.table(["Estudiante", "RUT", "Carrera", "Riesgo", "Motivos"], [22, 13, 20, 11, 44], enRiesgo.slice(0, MAX_FILAS).map((e) => [e.nombre, e.rut, e.carrera, e.riesgo, e.motivos]));
    if (enRiesgo.length > MAX_FILAS) d.p(`Se muestran ${MAX_FILAS} de ${enRiesgo.length}. La lista completa está en el archivo Excel.`, { color: GREY, size: 8 });
  } else d.p("No hay estudiantes en riesgo.", { color: GREY });
  d.h2(`Últimas atenciones (${s.atenciones.length})`);
  if (s.atenciones.length) {
    d.table(["Fecha", "Estudiante", "Tipo", "Tema", "Duración", "Estado"], [10, 24, 11, 31, 10, 14], s.atenciones.slice(0, MAX_FILAS).map((a) => [a.fecha, a.estudiante, a.tipo, a.tema, a.duracion, a.estado]));
    if (s.atenciones.length > MAX_FILAS) d.p(`Se muestran las ${MAX_FILAS} más recientes de ${s.atenciones.length}. El detalle completo está en el archivo Excel.`, { color: GREY, size: 8 });
  } else d.p("Sin atenciones registradas.", { color: GREY });
}

export function buildPdf(r: Reporte): Buffer {
  const d = new Doc(`Seguimiento estudiantil · ${r.generado}`);
  d.h1("Reporte del Panel general");
  d.p(`Generado el ${r.generado} por ${r.generadoPor}.`, { color: GREY });
  d.p(`Contiene ${r.secciones.length === 1 ? "1 panel" : `${r.secciones.length} paneles`}: ${r.secciones.map((s) => s.titulo).join("; ")}.`);
  d.h2("¿Qué muestra cada bloque del panel?");
  const usados = new Set(r.secciones.flatMap((s) => s.kpis.map((k) => k.clave).concat(s.graficos.map((g) => g.clave))));
  for (const b of PANEL_BLOQUES.filter((b) => usados.has(b.clave))) {
    d.p(b.label, { bold: true, gap: 0 });
    d.p(`Qué mide: ${BLOQUES_INFO[b.clave].que}`, { gap: 0, x: M + 8, size: 8.8 });
    d.p(`Cómo se calcula: ${BLOQUES_INFO[b.clave].calculo}`, { x: M + 8, size: 8.8, gap: 5 });
  }
  for (const s of r.secciones) { d.newPage(); seccion(d, s); }
  return d.build();
}
