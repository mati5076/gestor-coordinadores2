// ============================================================================
// Lógica de negocio: nivel de riesgo, alertas automáticas y KPIs.
// Puro TypeScript sin dependencias de Prisma ni de React — recibe arreglos
// planos (los mismos shapes que devuelve la base de datos, con fechas como
// strings "YYYY-MM-DD") y devuelve datos listos para renderizar.
// Es exactamente la misma lógica de la versión inicial en HTML, portada
// a tipos. Si agregas una regla de alerta nueva, este es el único lugar
// que debes tocar.
// ============================================================================

export type RiskLevel = "verde" | "amarillo" | "rojo";

/** Una materia que cursa el estudiante (cada una con su propia asistencia, rendimiento y evaluaciones). */
export type MateriaDTO = {
  id?: string;
  nombre: string;
  modalidad?: string | null; // electiva | practica | semipresencial | online | otra | null
  asistenciaMinima?: number | null; // % mínimo para aprobar la materia (null = online / tipo sin definir: sin mínimo)
  asistencia: number; // porcentaje de asistencia (0–100)
  rendimiento: "alto" | "medio" | "bajo";
  evaluacionesPerdidas: number;
};

export type StudentDTO = {
  /** RUT normalizado (ej. "12345678-5"): clave primaria del estudiante. */
  rut: string;
  nombre: string;
  matricula: string;
  carrera: string;
  email?: string | null;
  telefono?: string | null;
  riesgoManual: RiskLevel | null;
  abandono: boolean;
  materias: MateriaDTO[];
};

export type AtencionDTO = {
  id: string;
  studentRut: string;
  fecha: string; // YYYY-MM-DD
  responsable: string;
  tipo: string;
  tema: string;
  /** Minutos (redondeados) de la duración; se deriva de `duracion`. */
  duracionMin: number;
  /** Duración guardada en la base como tipo `time`, "HH:MM:SS". */
  duracion?: string;
  observaciones?: string | null;
  acuerdos?: string | null;
  estado: "abierto" | "seguimiento" | "cerrado";
  resueltoPrimerContacto: boolean;
  fechaSeguimientoComprometido: string | null;
  seguimientoCumplido: boolean | null;
  fechaCierre: string | null;
  updatedAt: string;
  /** Duración exacta de la atención en segundos (lo que hay en `duracion`). */
  duracionSeg?: number | null;
  /** Tiempo exacto, en segundos, que llevaba abierto el caso cuando se cerró; se congela al cerrar (null si no está cerrado). */
  tiempoCierreSeg?: number | null;
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  verde: "Sin riesgo",
  amarillo: "Riesgo medio",
  rojo: "Riesgo alto",
};

/** Puntos porcentuales sobre el mínimo hasta los que la asistencia se considera "baja" (riesgo medio). */
export const ASISTENCIA_MARGEN = 10;

export type Modalidad = "electiva" | "practica" | "semipresencial" | "online" | "otra";

/** Tipos de materia y la asistencia con la que se aprueban. `min: null` = sin asistencia (solo se evalúa). */
export const MODALIDADES: { value: Modalidad; label: string; min: number | null; desc: string }[] = [
  { value: "electiva", label: "Electiva presencial", min: 50, desc: "se aprueba con 50 % de asistencia" },
  { value: "practica", label: "Práctica", min: 60, desc: "se aprueba con 60 % de asistencia" },
  { value: "semipresencial", label: "Semipresencial", min: 70, desc: "se aprueba con 70 % de asistencia" },
  { value: "online", label: "Online", min: null, desc: "sin asistencia; solo se evalúa" },
  { value: "otra", label: "Otra (mínimo personalizado)", min: null, desc: "tú defines el mínimo" },
];

export const modalidadLabel = (m: string | null | undefined) => MODALIDADES.find((x) => x.value === m)?.label ?? "Sin definir";

/** Materias online: no llevan asistencia, así que no cuenta para el riesgo ni para las alertas. */
export const sinAsistencia = (s: Pick<MateriaDTO, "modalidad">) => s.modalidad === "online";

/**
 * % mínimo de asistencia para aprobar la materia del estudiante.
 * null = no hay mínimo: la materia es online o su tipo no se ha definido. Ya NO se asume 75 %
 * por defecto; mientras no haya mínimo, la asistencia no cuenta para el riesgo ni para las alertas.
 */
export function asistenciaMinimaDe(s: Pick<MateriaDTO, "modalidad" | "asistenciaMinima">): number | null {
  if (s.modalidad === "online") return null;
  return s.asistenciaMinima ?? null;
}

/**
 * Regla de "casi en el mínimo": si la asistencia de una materia está bajo el mínimo pero a lo más
 * a este número de puntos porcentuales de alcanzarlo (ej. mínimo 70 % y asistencia entre 66 % y 70 %),
 * el riesgo de esa materia es MEDIO en vez de alto…
 */
export const ASISTENCIA_CASI_MINIMO = 4;
/** …salvo que el estudiante tenga MÁS de esta cantidad de evaluaciones no rendidas en esa materia (3 o más), en cuyo caso rige la regla normal (riesgo alto). */
export const EVALUACIONES_MAX_CASI_MINIMO = 2;

/** Puntos porcentuales que le faltan a la materia para llegar al mínimo si está "casi" en él (0 < falta ≤ 4); si no, null. */
export function puntosParaMinimo(s: Pick<MateriaDTO, "modalidad" | "asistenciaMinima" | "asistencia">): number | null {
  const min = asistenciaMinimaDe(s);
  if (min === null || s.asistencia >= min) return null;
  const falta = Math.round((min - s.asistencia) * 10) / 10;
  return falta <= ASISTENCIA_CASI_MINIMO ? falta : null;
}

export type AsistenciaEstado = "na" | "critica" | "baja" | "normal";

/** Estado de la asistencia frente al mínimo de su materia: crítica (bajo el mínimo), baja (a menos de 10 puntos) o normal. */
export function asistenciaEstado(s: Pick<MateriaDTO, "modalidad" | "asistenciaMinima" | "asistencia">): AsistenciaEstado {
  const min = asistenciaMinimaDe(s);
  if (min === null) return "na";
  if (s.asistencia < min) return "critica";
  if (s.asistencia < min + ASISTENCIA_MARGEN) return "baja";
  return "normal";
}

const ASIS_ORDEN: Record<AsistenciaEstado, number> = { critica: 0, baja: 1, normal: 2, na: 3 };

/** Peor estado de asistencia entre las materias de un estudiante ("na" si ninguna lleva asistencia). */
export function peorAsistenciaEstado(materias: Pick<MateriaDTO, "modalidad" | "asistenciaMinima" | "asistencia">[]): AsistenciaEstado {
  return materias.map(asistenciaEstado).sort((a, b) => ASIS_ORDEN[a] - ASIS_ORDEN[b])[0] ?? "na";
}

/** Muestra un porcentaje sin ceros sobrantes: 82 → "82%", 82.5 → "82,5%". */
export function fmtPct(n: number) {
  return `${Number.isInteger(n) ? n : n.toFixed(1).replace(".", ",")}%`;
}

export const todayStr = () => new Date().toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);

type RiskResult = { level: RiskLevel; manual: boolean; reasons: string[] };

// RENDIMIENTO: computeRisk se llama varias veces por estudiante en una misma petición (KPIs, alertas, distribución de riesgo, avisos).
// Antes cada llamada recorría TODAS las atenciones (O(estudiantes × atenciones)). Ahora se cuentan una sola vez los casos abiertos por
// estudiante y se recuerda el resultado, ligado al arreglo de atenciones (WeakMap: se libera solo cuando el arreglo deja de usarse).
const abiertasCache = new WeakMap<AtencionDTO[], Map<string, number>>();
const riskCache = new WeakMap<AtencionDTO[], WeakMap<StudentDTO, RiskResult>>();

function abiertasPorEstudiante(atenciones: AtencionDTO[]): Map<string, number> {
  let m = abiertasCache.get(atenciones);
  if (!m) {
    m = new Map();
    for (const a of atenciones) if (a.estado !== "cerrado") m.set(a.studentRut, (m.get(a.studentRut) ?? 0) + 1);
    abiertasCache.set(atenciones, m);
  }
  return m;
}

/** Calcula el nivel de riesgo de un estudiante (o usa el override manual). */
export function computeRisk(student: StudentDTO, atenciones: AtencionDTO[]): RiskResult {
  let porAlumno = riskCache.get(atenciones);
  if (!porAlumno) { porAlumno = new WeakMap(); riskCache.set(atenciones, porAlumno); }
  const hit = porAlumno.get(student);
  if (hit) return hit;
  const r = computeRiskUncached(student, atenciones);
  porAlumno.set(student, r);
  return r;
}

function computeRiskUncached(student: StudentDTO, atenciones: AtencionDTO[]): RiskResult {
  if (student.riesgoManual) {
    return { level: student.riesgoManual, manual: true, reasons: ["Nivel asignado manualmente."] };
  }
  const reasons: string[] = [];
  let score = 0;

  // Cada materia se evalúa por separado; el riesgo del estudiante es el de su peor materia.
  for (const m of student.materias) {
    const pre = m.nombre ? `${m.nombre}: ` : "";
    const asisEstado = asistenciaEstado(m);
    const asisMin = asistenciaMinimaDe(m);

    // A 4 puntos o menos de llegar al mínimo de asistencia → riesgo medio sí o sí para esta materia,
    // a menos que tenga más de 2 evaluaciones no rendidas (ahí se aplican las reglas normales: riesgo alto).
    const falta = puntosParaMinimo(m);
    if (falta !== null && m.evaluacionesPerdidas <= EVALUACIONES_MAX_CASI_MINIMO) {
      score = Math.max(score, 1);
      reasons.push(`${pre}asistencia ${fmtPct(m.asistencia)}, a ${String(falta).replace(".", ",")} ${falta === 1 ? "punto" : "puntos"} de llegar al mínimo (${asisMin}%): riesgo medio.`);
      continue;
    }

    if (asisEstado === "critica") {
      score = Math.max(score, 2);
      reasons.push(`${pre}asistencia crítica (${fmtPct(m.asistencia)}, mínimo ${asisMin}%).`);
    } else if (asisEstado === "baja") {
      score = Math.max(score, 1);
      reasons.push(`${pre}asistencia baja (${fmtPct(m.asistencia)}, mínimo ${asisMin}%).`);
    }

    if (m.rendimiento === "bajo") {
      score = Math.max(score, 2);
      reasons.push(`${pre}bajo rendimiento académico.`);
    } else if (m.rendimiento === "medio") {
      score = Math.max(score, 1);
      reasons.push(`${pre}rendimiento académico medio.`);
    }

    if (m.evaluacionesPerdidas >= 2) {
      score = Math.max(score, 2);
      reasons.push(`${pre}${m.evaluacionesPerdidas} evaluaciones no rendidas.`);
    } else if (m.evaluacionesPerdidas >= 1) {
      score = Math.max(score, 1);
      reasons.push(`${pre}1 evaluación no rendida.`);
    }
  }

  const abiertas = abiertasPorEstudiante(atenciones).get(student.rut) ?? 0;
  if (abiertas >= 3) {
    score = Math.max(score, 2);
    reasons.push(`${abiertas} casos abiertos simultáneos.`);
  } else if (abiertas === 2) {
    score = Math.max(score, 1);
    reasons.push("2 casos abiertos simultáneos.");
  }

  if (reasons.length === 0) reasons.push("Sin factores de riesgo registrados.");
  const level: RiskLevel = score >= 2 ? "rojo" : score === 1 ? "amarillo" : "verde";
  return { level, manual: false, reasons };
}

export type Alert = {
  studentRut: string;
  tipo: string;
  detalle: string;
  risk: RiskLevel;
  ic: string;
};

const RISK_ORDER: Record<RiskLevel, number> = { rojo: 0, amarillo: 1, verde: 2 };

/**
 * Genera alertas automáticas a partir de las reglas del negocio (asistencia, rendimiento y evaluaciones no rendidas).
 * Ya NO se generan las antiguas alertas «pendientes» (seguimiento comprometido vencido / caso sin seguimiento hace N días):
 * se eliminaron de la sección Alertas.
 */
export function computeAlerts(students: StudentDTO[], atenciones: AtencionDTO[]): Alert[] {
  const alerts: Alert[] = [];

  for (const s of students) {
    if (s.abandono) continue;
    const risk = computeRisk(s, atenciones).level;
    for (const m of s.materias) {
      const pre = m.nombre ? `${m.nombre}: ` : "";
      const asisEstado = asistenciaEstado(m);
      if (asisEstado === "critica" || asisEstado === "baja") alerts.push({ studentRut: s.rut, tipo: "Asistencia baja", detalle: `${pre}${fmtPct(m.asistencia)} de asistencia (mínimo ${asistenciaMinimaDe(m)}%).`, risk, ic: "📅" });
      if (m.rendimiento === "bajo") alerts.push({ studentRut: s.rut, tipo: "Bajo rendimiento académico", detalle: `${pre}rendimiento clasificado como bajo.`, risk, ic: "📉" });
      if (m.evaluacionesPerdidas >= 1) alerts.push({ studentRut: s.rut, tipo: "Evaluaciones no rendidas", detalle: `${pre}${m.evaluacionesPerdidas} evaluación(es) no rendida(s).`, risk, ic: "📝" });
    }
  }

  return alerts.sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk]);
}

export type KPIs = {
  totalAtenciones: number;
  totalStudents: number;
  promAtencionesPorEstudiante: number;
  topEstudiantes: { studentRut: string; nombre: string; count: number }[];
  tiempoPromedioPorTipo: { tipo: string; prom: number; n: number }[];
  tiempoPromedioGeneral: number;
  tiempoResolucion: number | null;
  tasaPrimerContacto: number;
  nCerrados: number;
  nAbiertos: number;
  nSeguimiento: number;
  pctCerrados: number;
  tasaReincidencia: number;
  topMotivos: [string, number][];
  tasaAbandono: number;
  conRiesgoCount: number;
  tasaCumplimiento: number | null;
  conSeguimientoCount: number;
  riskDist: Record<RiskLevel, number>;
};

/** Calcula los 8 KPIs clave a partir de un conjunto de atenciones (ya filtrado por período si aplica). */
export function computeKPIs(students: StudentDTO[], atenciones: AtencionDTO[]): KPIs {
  const totalAtenciones = atenciones.length;
  const totalStudents = students.length;

  // 1. Cantidad de atenciones por estudiante
  const porEstudiante: Record<string, number> = {};
  atenciones.forEach((a) => (porEstudiante[a.studentRut] = (porEstudiante[a.studentRut] || 0) + 1));
  const promAtencionesPorEstudiante = totalStudents ? totalAtenciones / totalStudents : 0;
  const topEstudiantes = Object.entries(porEstudiante)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => ({ studentRut: id, nombre: students.find((s) => s.rut === id)?.nombre ?? "—", count }));

  // 2. Tiempo promedio de atención por tipo
  // Se promedia con los segundos exactos de la columna `time` y se entrega en minutos con un decimal (12,5 min).
  const segDe = (a: AtencionDTO) => a.duracionSeg ?? (a.duracionMin || 0) * 60;
  const aMin = (seg: number) => Math.round((seg / 60) * 10) / 10;
  const porTipo: Record<string, { sum: number; n: number }> = {};
  atenciones.forEach((a) => {
    porTipo[a.tipo] = porTipo[a.tipo] || { sum: 0, n: 0 };
    porTipo[a.tipo].sum += segDe(a);
    porTipo[a.tipo].n++;
  });
  const tiempoPromedioPorTipo = Object.entries(porTipo).map(([tipo, v]) => ({ tipo, prom: v.n ? aMin(v.sum / v.n) : 0, n: v.n }));
  const tiempoPromedioGeneral = totalAtenciones ? aMin(atenciones.reduce((s, a) => s + segDe(a), 0) / totalAtenciones) : 0;

  // 3. Tiempo de resolución de casos cerrados
  const cerrados = atenciones.filter((a) => a.estado === "cerrado" && a.fechaCierre);
  const tiempoResolucion = cerrados.length
    ? Math.round(cerrados.reduce((s, a) => s + daysBetween(a.fecha, a.fechaCierre as string), 0) / cerrados.length)
    : null;

  // 4. Tasa de resolución en primer contacto
  const resueltosPrimerContacto = atenciones.filter((a) => a.resueltoPrimerContacto).length;
  const tasaPrimerContacto = totalAtenciones ? Math.round((resueltosPrimerContacto / totalAtenciones) * 100) : 0;

  // 5. Casos cerrados vs abiertos
  const nCerrados = atenciones.filter((a) => a.estado === "cerrado").length;
  const nAbiertos = atenciones.filter((a) => a.estado === "abierto").length;
  const nSeguimiento = atenciones.filter((a) => a.estado === "seguimiento").length;
  const pctCerrados = totalAtenciones ? Math.round((nCerrados / totalAtenciones) * 100) : 0;

  // 6. Reincidencia de consultas (mismo tema)
  const temaPorEstudiante: Record<string, Record<string, number>> = {};
  atenciones.forEach((a) => {
    const tema = (a.tema || "").trim().toLowerCase();
    if (!tema) return;
    temaPorEstudiante[a.studentRut] = temaPorEstudiante[a.studentRut] || {};
    temaPorEstudiante[a.studentRut][tema] = (temaPorEstudiante[a.studentRut][tema] || 0) + 1;
  });
  let reincidentes = 0,
    conAtencion = 0;
  Object.values(temaPorEstudiante).forEach((temas) => {
    conAtencion++;
    if (Object.values(temas).some((c) => c > 1)) reincidentes++;
  });
  const tasaReincidencia = conAtencion ? Math.round((reincidentes / conAtencion) * 100) : 0;

  const conteoTemas: Record<string, number> = {};
  atenciones.forEach((a) => {
    const t = (a.tema || "Sin especificar").trim();
    conteoTemas[t] = (conteoTemas[t] || 0) + 1;
  });
  const topMotivos = Object.entries(conteoTemas).sort((a, b) => b[1] - a[1]).slice(0, 5) as [string, number][];

  // 7. Tasa de abandono asociada a estudiantes con alertas (riesgo != verde)
  const conRiesgo = students.filter((s) => computeRisk(s, atenciones).level !== "verde");
  const abandonoEntreRiesgo = conRiesgo.filter((s) => s.abandono).length;
  const tasaAbandono = conRiesgo.length ? Math.round((abandonoEntreRiesgo / conRiesgo.length) * 100) : 0;

  // 8. Cumplimiento de seguimiento comprometido
  const today = todayStr();
  const conSeguimiento = atenciones.filter((a) => a.fechaSeguimientoComprometido && a.fechaSeguimientoComprometido <= today);
  const cumplidos = conSeguimiento.filter((a) => a.seguimientoCumplido === true);
  const tasaCumplimiento = conSeguimiento.length ? Math.round((cumplidos.length / conSeguimiento.length) * 100) : null;

  const riskDist: Record<RiskLevel, number> = { verde: 0, amarillo: 0, rojo: 0 };
  students.forEach((s) => riskDist[computeRisk(s, atenciones).level]++);

  return {
    totalAtenciones, totalStudents, promAtencionesPorEstudiante, topEstudiantes,
    tiempoPromedioPorTipo, tiempoPromedioGeneral, tiempoResolucion, tasaPrimerContacto,
    nCerrados, nAbiertos, nSeguimiento, pctCerrados, tasaReincidencia, topMotivos,
    tasaAbandono, conRiesgoCount: conRiesgo.length, tasaCumplimiento, conSeguimientoCount: conSeguimiento.length,
    riskDist,
  };
}

export const TIPOS_ATENCION = ["Académica", "Financiera", "Personal", "Psicosocial", "Otra"] as const;
export const AREAS_DERIVACION = ["Apoyo académico", "Área psicosocial", "Financiamiento / Aranceles", "Otra"] as const;

/** Coordinador que puede figurar como responsable de una atención (ver lib/coordinadores.ts). */
export type CoordinadorOpt = {
  nombre: string;
  /** Carreras que tiene asignadas. */
  carreras: string[];
  /** true = puede atender todas las carreras (cuenta administradora). */
  todas: boolean;
  /** Rol de la cuenta, para mostrar «Nombre (rol)» en la lista de responsables. */
  rol?: "super" | "admin" | "coordinador";
};

/** Texto de la lista de responsables: «Kevin Ibarra (coordinador)». El valor guardado sigue siendo solo el nombre. */
export const etiquetaResponsable = (coordinadores: CoordinadorOpt[], nombre: string): string => {
  const rol = coordinadores.find((c) => c.nombre === nombre)?.rol;
  const txt = rol === "super" ? "super administrador" : rol === "admin" ? "administrador" : rol === "coordinador" ? "coordinador" : "";
  return txt ? `${nombre} (${txt})` : nombre;
};

/** Nombres de los coordinadores que pueden atender a un estudiante de la carrera dada. */
export const coordinadoresDeCarrera = (coordinadores: CoordinadorOpt[], carrera: string | undefined | null): string[] =>
  coordinadores.filter((c) => c.todas || (!!carrera && c.carreras.includes(carrera))).map((c) => c.nombre);
