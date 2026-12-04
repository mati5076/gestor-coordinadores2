import { prisma } from "@/lib/prisma";
import { computeKPIs, computeAlerts, computeRisk, RISK_LABEL, type StudentDTO, type AtencionDTO, type KPIs, type Alert } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { getScopeForUser, type Scope } from "@/lib/scope";
import { isAdminEmail } from "@/lib/auth";
import { PANEL_BLOQUES, PERMISOS, type PanelClave } from "@/lib/permisos";
import { fmtMin, segToHHMMSS } from "@/lib/duration";
import { formatRut } from "@/lib/rut";

// ============================================================================
// Cálculo del Panel general (lo usan app/page.tsx y los reportes descargables Excel / PDF / Word).
// Una sola fuente de verdad: lo que el coordinador ve en pantalla es lo que sale en el archivo.
// ============================================================================

export const mismoNombre = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

export type PanelCalc = {
  students: StudentDTO[];
  todas: AtencionDTO[];
  /** Atenciones que cuentan en las métricas: todas (panel global) o solo las del coordinador (panel individual). */
  propias: AtencionDTO[];
  k: KPIs;
  riesgo: Record<"verde" | "amarillo" | "rojo", number>;
  alerts: Alert[];
  alertasPorTipo: { tipo: string; alto: number; medio: number }[];
};

/**
 * `alcance`: carreras y permisos de quien se mira. `individual`: true = panel de un coordinador (sus estudiantes y SUS atenciones).
 */
export async function calcularPanel(alcance: Scope, individual: boolean, dueno: string): Promise<PanelCalc> {
  const [studentsRaw, atencionesRaw] = await Promise.all([
    prisma.student.findMany({ where: alcance.studentWhere, include: withMaterias }),
    prisma.atencion.findMany({ where: alcance.atencionWhere }),
  ]);
  const students = studentsRaw.map(toStudentDTO);
  const todas = atencionesRaw.map(toAtencionDTO);
  // Las métricas de atención de un coordinador salen de lo que él atendió; el riesgo de cada estudiante se calcula con todos sus casos abiertos.
  const propias = individual ? todas.filter((a) => mismoNombre(a.responsable, dueno)) : todas;
  const k = computeKPIs(students, propias);
  const riesgo = individual ? computeKPIs(students, todas).riskDist : k.riskDist;
  const alerts = computeAlerts(students, todas);
  const porTipo = new Map<string, { tipo: string; alto: number; medio: number }>();
  for (const a of alerts) {
    const f = porTipo.get(a.tipo) ?? { tipo: a.tipo, alto: 0, medio: 0 };
    if (a.risk === "rojo") f.alto++; else f.medio++;
    porTipo.set(a.tipo, f);
  }
  const alertasPorTipo = [...porTipo.values()].sort((x, y) => y.alto + y.medio - (x.alto + x.medio));
  return { students, todas, propias, k, riesgo, alerts, alertasPorTipo };
}

// ── Explicación de cada bloque del panel (se imprime en los reportes y se usa de ayuda) ──
export const BLOQUES_INFO: Record<PanelClave, { que: string; calculo: string }> = {
  riesgo: {
    que: "Cuántos estudiantes necesitan seguimiento prioritario, separados en riesgo alto (rojo) y riesgo medio (amarillo).",
    calculo: "El riesgo de cada estudiante es el de su peor materia: asistencia bajo el mínimo de la materia (crítica) o a menos de 10 puntos de él (baja), rendimiento bajo/medio, evaluaciones no rendidas (1 = medio, 2 o más = alto) y casos abiertos simultáneos (2 = medio, 3 o más = alto). Un nivel asignado a mano por el coordinador manda sobre el cálculo.",
  },
  cerrados: {
    que: "Qué porcentaje de las atenciones ya terminó (estado «cerrado»). Mide la capacidad de resolver los casos.",
    calculo: "Atenciones cerradas ÷ total de atenciones × 100. Abajo se indica «X de Y atenciones».",
  },
  primerContacto: {
    que: "Porcentaje de atenciones que se resolvieron en el primer contacto, sin necesidad de seguimiento posterior.",
    calculo: "Atenciones marcadas «Se resolvió en el primer contacto» ÷ total de atenciones × 100.",
  },
  atencionesPorEstudiante: {
    que: "Carga de atención: cuántas atenciones recibe en promedio cada estudiante del alcance.",
    calculo: "Total de atenciones ÷ cantidad de estudiantes (activos, de las carreras que atiende). En el panel de un coordinador solo cuentan las atenciones donde él es el responsable.",
  },
  tiempoPromedio: {
    que: "Tiempo que dura en promedio una atención.",
    calculo: "Promedio de la duración de cada atención, que se guarda como hora exacta (hh:mm:ss, tipo time) del cronómetro del formulario; se muestra en minutos con un decimal (12,5 min = 12 min 30 s).",
  },
  reincidencia: {
    que: "Qué porcentaje de los estudiantes atendidos volvió a consultar por el mismo tema.",
    calculo: "Estudiantes con al menos un tema repetido (sin distinguir mayúsculas) ÷ estudiantes con atenciones × 100.",
  },
  graficoTiempo: {
    que: "Gráfico de columnas: minutos promedio por atención según el tipo de requerimiento (Académica, Financiera, Personal, Psicosocial, Otra).",
    calculo: "Promedio de la duración (hh:mm:ss) de las atenciones de cada tipo; la línea punteada es el promedio general.",
  },
  graficoEstado: {
    que: "Reparto de las atenciones entre abiertas, en seguimiento y cerradas.",
    calculo: "Conteo de atenciones por estado.",
  },
  graficoAlertas: {
    que: "Alertas vigentes agrupadas por tipo (asistencia baja, bajo rendimiento, evaluaciones no rendidas) y nivel de riesgo.",
    calculo: "Se genera una alerta por cada materia con asistencia crítica/baja, rendimiento bajo o evaluaciones no rendidas; los estudiantes con abandono registrado no generan alertas. Siempre usa todas las atenciones del estudiante para calcular su riesgo.",
  },
  graficoTop: {
    que: "Los 5 estudiantes con más atenciones registradas.",
    calculo: "Conteo de atenciones por estudiante, de mayor a menor.",
  },
};

export type KpiRow = { clave: PanelClave; label: string; valor: string; detalle: string };
export type ChartRow = { etiqueta: string; valor: number; texto: string };
export type GraficoSec = { clave: PanelClave; titulo: string; descripcion: string; filas: ChartRow[]; nota?: string };
export type EstudianteRow = { nombre: string; rut: string; carrera: string; riesgo: string; materias: number; atenciones: number; motivos: string };
export type AtencionRow = { fecha: string; estudiante: string; rut: string; tipo: string; tema: string; duracion: string; estado: string; responsable: string; tiempoCierre: string; fechaCierre: string };

export type FichaCoordinador = {
  nombre: string; email: string; habilitado: boolean; carreras: string[];
  permisos: { label: string; activo: boolean }[];
  ocultos: string[];
};

export type PanelReporte = {
  /** «Panel general (todos)» o «Ficha de <nombre>». */
  titulo: string;
  alcance: string;
  ficha: FichaCoordinador | null;
  kpis: KpiRow[];
  graficos: GraficoSec[];
  /** Resumen de riesgo de los estudiantes (siempre se muestra, como en el panel). */
  riesgo: { alto: number; medio: number; bajo: number };
  totalEstudiantes: number;
  totalAtenciones: number;
  estudiantes: EstudianteRow[];
  atenciones: AtencionRow[];
  /** Bloques ocultos (no se imprimen) para ese coordinador. */
  bloquesOcultos: string[];
};

const ESTADO: Record<string, string> = { abierto: "Abierto", seguimiento: "En seguimiento", cerrado: "Cerrado" };
const dmy = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

export type Coordinador = { id: string; nombre: string; email: string; habilitado: boolean };

export async function listarCoordinadores(): Promise<Coordinador[]> {
  const users = await prisma.user.findMany({ select: { id: true, nombre: true, email: true, habilitado: true }, orderBy: { nombre: "asc" } });
  return users.filter((u) => !isAdminEmail(u.email));
}

/** Panel general (global o de un coordinador) en forma de datos listos para volcar a Excel, PDF o Word. */
export async function buildPanelReporte(adminScope: Scope, coord: Coordinador | null): Promise<PanelReporte> {
  const alcance = coord ? await getScopeForUser(coord) : adminScope;
  const individual = !!coord;
  const dueno = coord?.nombre ?? adminScope.nombre;
  const c = await calcularPanel(alcance, individual, dueno);
  const ocultos = new Set<PanelClave>(coord ? alcance.permisos.panelOcultos : []);
  const ver = (k: PanelClave) => !ocultos.has(k);
  const { k, riesgo, alerts, alertasPorTipo } = c;

  const kpis: KpiRow[] = ([
    ["riesgo", "Estudiantes en riesgo", String(riesgo.rojo + riesgo.amarillo), `${riesgo.rojo} en riesgo alto · ${riesgo.amarillo} en riesgo medio`],
    ["cerrados", "Casos cerrados", `${k.pctCerrados}%`, `${k.nCerrados} de ${k.totalAtenciones} atenciones`],
    ["primerContacto", "Resolución en 1er contacto", `${k.tasaPrimerContacto}%`, "de las atenciones registradas"],
    ["atencionesPorEstudiante", "Atenciones por estudiante", k.promAtencionesPorEstudiante.toFixed(1).replace(".", ","), `promedio · ${k.totalAtenciones} atenciones ${individual ? "de este coordinador" : "totales"}`],
    ["tiempoPromedio", "Tiempo promedio de atención", fmtMin(k.tiempoPromedioGeneral), "promedio general por atención"],
    ["reincidencia", "Reincidencia de consultas", `${k.tasaReincidencia}%`, "estudiantes con mismo tema recurrente"],
  ] as [PanelClave, string, string, string][]).filter(([cl]) => ver(cl)).map(([clave, label, valor, detalle]) => ({ clave, label, valor, detalle }));

  const graficos: GraficoSec[] = [];
  if (ver("graficoTiempo")) graficos.push({
    clave: "graficoTiempo", titulo: "Tiempo promedio por tipo de requerimiento", descripcion: "Minutos promedio por atención, según tipo",
    filas: k.tiempoPromedioPorTipo.map((t) => ({ etiqueta: t.tipo, valor: t.prom, texto: `${fmtMin(t.prom)} · ${t.n} atención(es)` })),
    nota: `Promedio general: ${fmtMin(k.tiempoPromedioGeneral)}`,
  });
  if (ver("graficoEstado")) graficos.push({
    clave: "graficoEstado", titulo: "Estado de los casos", descripcion: "Distribución abiertos / en seguimiento / cerrados",
    filas: [
      { etiqueta: "Abiertos", valor: k.nAbiertos, texto: String(k.nAbiertos) },
      { etiqueta: "En seguimiento", valor: k.nSeguimiento, texto: String(k.nSeguimiento) },
      { etiqueta: "Cerrados", valor: k.nCerrados, texto: String(k.nCerrados) },
    ],
  });
  if (ver("graficoAlertas")) graficos.push({
    clave: "graficoAlertas", titulo: "Alertas prioritarias", descripcion: `Alertas vigentes por tipo y nivel de riesgo · ${alerts.length} en total`,
    filas: alertasPorTipo.map((a) => ({ etiqueta: a.tipo, valor: a.alto + a.medio, texto: `${a.alto} alto · ${a.medio} medio` })),
  });
  if (ver("graficoTop")) graficos.push({
    clave: "graficoTop", titulo: "Estudiantes con más atenciones", descripcion: "Cantidad de atenciones registradas por estudiante",
    filas: k.topEstudiantes.map((t) => ({ etiqueta: t.nombre, valor: t.count, texto: String(t.count) })),
  });

  const porRut = new Map(c.students.map((s) => [s.rut, s]));
  const estudiantes: EstudianteRow[] = c.students.map((s) => {
    const r = computeRisk(s, c.todas);
    return {
      nombre: s.nombre, rut: formatRut(s.rut), carrera: s.carrera, riesgo: RISK_LABEL[r.level], materias: s.materias.length,
      atenciones: c.propias.filter((a) => a.studentRut === s.rut).length,
      motivos: r.level === "verde" ? "" : r.reasons.join(" "),
    };
  }).sort((a, b) => ["Riesgo alto", "Riesgo medio", "Sin riesgo"].indexOf(a.riesgo) - ["Riesgo alto", "Riesgo medio", "Sin riesgo"].indexOf(b.riesgo) || a.nombre.localeCompare(b.nombre, "es"));

  const atenciones: AtencionRow[] = [...c.propias].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((a) => ({
    fecha: dmy(a.fecha), estudiante: porRut.get(a.studentRut)?.nombre ?? "—", rut: formatRut(a.studentRut), tipo: a.tipo, tema: a.tema,
    duracion: segToHHMMSS(a.duracionSeg ?? a.duracionMin * 60), estado: ESTADO[a.estado] ?? a.estado, responsable: a.responsable,
    tiempoCierre: a.estado === "cerrado" && a.tiempoCierreSeg != null ? segToHHMMSS(Math.min(86399, a.tiempoCierreSeg)) + (a.tiempoCierreSeg > 86399 ? "+" : "") : "",
    fechaCierre: dmy(a.fechaCierre),
  }));

  let ficha: FichaCoordinador | null = null;
  if (coord) {
    ficha = {
      nombre: coord.nombre, email: coord.email, habilitado: coord.habilitado, carreras: alcance.carreras ?? [],
      permisos: PERMISOS.map((p) => ({ label: p.label, activo: alcance.permisos[p.clave] })),
      ocultos: PANEL_BLOQUES.filter((b) => ocultos.has(b.clave)).map((b) => b.label),
    };
  }

  return {
    titulo: coord ? `Ficha de ${coord.nombre}` : "Panel general (todos los coordinadores)",
    alcance: coord ? `Sus estudiantes (carreras que atiende) y las atenciones donde ${coord.nombre} es el responsable.` : "Todos los estudiantes activos y todas las atenciones.",
    ficha, kpis, graficos,
    riesgo: { alto: riesgo.rojo, medio: riesgo.amarillo, bajo: riesgo.verde },
    totalEstudiantes: c.students.length, totalAtenciones: c.propias.length,
    estudiantes, atenciones,
    bloquesOcultos: ficha?.ocultos ?? [],
  };
}

export type Reporte = { generado: string; generadoPor: string; secciones: PanelReporte[] };
