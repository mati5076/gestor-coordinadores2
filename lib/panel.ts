import { prisma } from "@/lib/prisma";
import { computeKPIs, computeAlerts, computeRisk, RISK_LABEL, type StudentDTO, type AtencionDTO, type KPIs, type Alert } from "@/lib/logic";
import { toStudentDTO, toAtencionDTO, withMaterias } from "@/lib/data";
import { getScopeForUser, type Scope } from "@/lib/scope";
import { rolDe, nombreConRol, ROL_NOMBRE, type Rol } from "@/lib/roles";
import { PANEL_BLOQUES, PERMISOS, type PanelClave } from "@/lib/permisos";
import { fmtMin, segToHHMMSS } from "@/lib/duration";
import { formatRut } from "@/lib/rut";
import { todayStr } from "@/lib/logic";
import { carrerasConMasAtenciones, serieMensual, proximosSeguimientos, type SerieMes } from "@/lib/dashboard-extra";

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

/**
 * Explicación de los elementos NUEVOS del panel rediseñado (indicador de carreras, gráfico por mes, próximos seguimientos y
 * atenciones recientes). No son bloques que el administrador pueda ocultar por separado, por eso no están en BLOQUES_INFO.
 */
export const BLOQUES_NUEVOS_INFO: { clave: "carreras" | "serie" | "riesgoDist" | "seguimientos" | "recientes"; titulo: string; que: string; calculo: string }[] = [
  {
    clave: "carreras", titulo: "Carreras con más atenciones",
    que: "Las 3 carreras cuyos estudiantes concentran más atenciones: sirve para ver dónde se está dedicando más tiempo de atención.",
    calculo: "Se cuenta cada atención en la carrera del estudiante atendido y se ordenan de mayor a menor. El porcentaje es la parte que representa cada carrera sobre el total de atenciones consideradas. Se muestra junto con «Atenciones por estudiante» (si ese bloque está oculto, tampoco aparece).",
  },
  {
    clave: "serie", titulo: "Atenciones por mes (registradas vs cerradas)",
    que: "Gráfico de líneas que compara, mes a mes, cuántas atenciones se registraron y cuántos casos se cerraron en los últimos 6 meses.",
    calculo: "«Registradas» cuenta las atenciones según la fecha en que se hicieron; «Cerradas» cuenta los casos según su fecha de cierre. El mes en curso aparece incompleto, por eso suele verse más bajo.",
  },
  {
    clave: "riesgoDist", titulo: "Riesgo de los estudiantes",
    que: "Reparto de los estudiantes entre sin riesgo, riesgo medio y riesgo alto.",
    calculo: "Se usa el nivel de riesgo de cada estudiante (el de su peor materia, o el asignado a mano), igual que en el indicador «Estudiantes en riesgo».",
  },
  {
    clave: "seguimientos", titulo: "Próximos seguimientos",
    que: "Seguimientos comprometidos con estudiantes cuyo caso todavía no está cerrado, para saber a quién hay que contactar pronto.",
    calculo: "Atenciones abiertas o en seguimiento con fecha de seguimiento comprometida. Se muestran primero las próximas (de la más cercana a la más lejana) y después las ya vencidas, que se marcan como tales.",
  },
  {
    clave: "recientes", titulo: "Atenciones recientes",
    que: "Los últimos registros de atención, con estudiante, tipo, tema, responsable, duración y estado.",
    calculo: "Las atenciones más recientes por fecha de atención (de las que cuentan en este panel).",
  },
];

export type KpiRow = { clave: PanelClave; label: string; valor: string; detalle: string };
export type ChartRow = { etiqueta: string; valor: number; texto: string };
export type GraficoSec = { clave: PanelClave; titulo: string; descripcion: string; filas: ChartRow[]; nota?: string };
export type EstudianteRow = { nombre: string; rut: string; carrera: string; riesgo: string; materias: number; atenciones: number; motivos: string };
export type AtencionRow = { fecha: string; estudiante: string; rut: string; tipo: string; tema: string; duracion: string; estado: string; responsable: string; tiempoCierre: string; fechaCierre: string };

export type FichaCoordinador = {
  nombre: string; email: string; habilitado: boolean; carreras: string[];
  /** Rol de la cuenta: «coordinador», «administrador» o «super administrador». */
  rol: string;
  permisos: { label: string; activo: boolean }[];
  ocultos: string[];
};

export type SeguimientoRow = { fecha: string; estudiante: string; tema: string; cuando: string };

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
  /** Carreras con más atenciones (vacío si el bloque está oculto para ese coordinador). */
  carreras: ChartRow[];
  /** Atenciones registradas vs cerradas por mes (últimos 6 meses). */
  serieMensual: SerieMes[];
  /** Próximos seguimientos comprometidos (casos no cerrados). */
  seguimientos: SeguimientoRow[];
};

const ESTADO: Record<string, string> = { abierto: "Abierto", seguimiento: "En seguimiento", cerrado: "Cerrado" };
const dmy = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

/** Cuenta con panel propio: un coordinador o un administrador (el administrador también es un coordinador más, con todas las carreras). */
export type Coordinador = { id: string; nombre: string; email: string; habilitado: boolean; rol: Rol };

/** Todas las cuentas que tienen panel (coordinadores y administradores), ordenadas por nombre. */
export async function listarCoordinadores(): Promise<Coordinador[]> {
  const users = await prisma.user.findMany({ select: { id: true, nombre: true, email: true, habilitado: true, esAdmin: true }, orderBy: { nombre: "asc" } });
  return users.map(({ esAdmin, ...c }) => ({ ...c, rol: rolDe({ email: c.email, esAdmin }) }));
}

/** Panel general (global o de un coordinador) en forma de datos listos para volcar a Excel, PDF o Word. */
export async function buildPanelReporte(adminScope: Scope, coord: Coordinador | null): Promise<PanelReporte> {
  const alcance = coord ? await getScopeForUser(coord) : adminScope;
  const individual = !!coord;
  const dueno = coord?.nombre ?? adminScope.nombre;
  const c = await calcularPanel(alcance, individual, dueno);
  return armarReporte(c, { alcance, individual, coord });
}

/** Arma el reporte a partir de los datos ya calculados (sin acceso a la base de datos). */
export function armarReporte(c: PanelCalc, { alcance, individual, coord, hoy = todayStr() }: { alcance: Pick<Scope, "carreras" | "permisos">; individual: boolean; coord: Coordinador | null; hoy?: string }): PanelReporte {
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
      nombre: coord.nombre, email: coord.email, habilitado: coord.habilitado, rol: ROL_NOMBRE[coord.rol],
      // El administrador atiende todas las carreras (alcance.carreras = null).
      carreras: alcance.carreras ?? ["Todas las carreras"],
      permisos: PERMISOS.map((p) => ({ label: p.label, activo: alcance.permisos[p.clave] })),
      ocultos: PANEL_BLOQUES.filter((b) => ocultos.has(b.clave)).map((b) => b.label),
    };
  }

  return {
    titulo: coord ? `Ficha de ${nombreConRol(coord.nombre, coord.rol)}` : "Panel general (todos los coordinadores)",
    alcance: coord
      ? (coord.rol === "coordinador"
        ? `Sus estudiantes (carreras que atiende) y las atenciones donde ${coord.nombre} es el responsable.`
        : `Todos los estudiantes activos (atiende todas las carreras) y las atenciones donde ${coord.nombre} es el responsable.`)
      : "Todos los estudiantes activos y todas las atenciones.",
    ficha, kpis, graficos,
    riesgo: { alto: riesgo.rojo, medio: riesgo.amarillo, bajo: riesgo.verde },
    totalEstudiantes: c.students.length, totalAtenciones: c.propias.length,
    estudiantes, atenciones,
    bloquesOcultos: ficha?.ocultos ?? [],
    carreras: ver("atencionesPorEstudiante")
      ? carrerasConMasAtenciones(c.propias, c.students).map((r) => ({ etiqueta: r.carrera, valor: r.count, texto: `${r.count} atención(es) · ${r.pct}%` }))
      : [],
    serieMensual: serieMensual(c.propias, hoy),
    seguimientos: proximosSeguimientos(c.propias, c.students, hoy, 8).map((s) => ({
      fecha: dmy(s.fecha), estudiante: s.nombre, tema: s.tema,
      cuando: s.dias === 0 ? "Hoy" : s.dias === 1 ? "Mañana" : s.dias > 0 ? `En ${s.dias} días` : s.vencido ? `Vencido (hace ${-s.dias} d)` : "",
    })),
  };
}

export type Reporte = { generado: string; generadoPor: string; secciones: PanelReporte[] };
