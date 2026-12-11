"use server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseCSV } from "@/lib/csv";
import { MODALIDADES } from "@/lib/logic";
import { getScope, errorSinPermiso } from "@/lib/scope";
import { normalizeRut, formatRut, esRutListaNegra } from "@/lib/rut";
import { registrarBitacora } from "@/lib/bitacora";
import { revalidatePath } from "@/lib/revalidar";

export type ImportResult = {
  ok: boolean;
  message?: string;
  creados: number;
  actualizados: number;
  /** Materias creadas o actualizadas. */
  materias?: number;
  errores: { fila: number; motivo: string }[];
};

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_FILAS = 5000;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Encabezados aceptados (normalizados) -> campo interno
const ALIASES: Record<string, string> = {
  nombre: "nombre", "nombre completo": "nombre", estudiante: "nombre",
  rut: "rut", run: "rut", "rut alumno": "rut", "rut estudiante": "rut", "rut del estudiante": "rut",
  matricula: "matricula", id: "matricula", "matricula id": "matricula", "n matricula": "matricula",
  carrera: "carrera",
  materia: "materia", seccion: "materia", "seccion materia": "materia", asignatura: "materia", "nombre de la materia": "materia",
  email: "email", correo: "email", "correo electronico": "email",
  telefono: "telefono", celular: "telefono", fono: "telefono",
  asistencia: "asistencia", "% asistencia": "asistencia", "asistencia %": "asistencia", "porcentaje de asistencia": "asistencia", "porcentaje asistencia": "asistencia",
  rendimiento: "rendimiento",
  modalidad: "modalidad", "tipo de materia": "modalidad", "tipo materia": "modalidad", tipo: "modalidad",
  "asistencia minima": "asistenciaMinima", "asistencia minima %": "asistenciaMinima", "minimo asistencia": "asistenciaMinima", asistenciaminima: "asistenciaMinima",
  "evaluaciones perdidas": "evaluacionesPerdidas", "evaluaciones no rendidas": "evaluacionesPerdidas", evaluacionesperdidas: "evaluacionesPerdidas",
  riesgo: "riesgoManual", "nivel de riesgo": "riesgoManual", "riesgo manual": "riesgoManual", riesgomanual: "riesgoManual",
  abandono: "abandono",
};

// Nombres aceptados para el tipo de materia (normalizados) -> valor interno
const MODALIDAD_ALIASES: Record<string, string> = {
  electiva: "electiva", "electiva presencial": "electiva", presencial: "electiva",
  practica: "practica", practico: "practica",
  semipresencial: "semipresencial", "semi presencial": "semipresencial",
  online: "online", "en linea": "online", virtual: "online",
  otra: "otra", otro: "otra",
};
const RENDIMIENTOS = ["alto", "medio", "bajo"];
const RIESGOS = ["verde", "amarillo", "rojo"];
const esSi = (v: string) => ["si", "s", "true", "1", "x", "yes", "y"].includes(norm(v));

export async function importStudentsCSV(formData: FormData): Promise<ImportResult> {
  const vacio = { creados: 0, actualizados: 0, errores: [] as ImportResult["errores"] };

  const scope = await getScope();
  if (!scope) return { ok: false, message: "Sesión no válida. Vuelve a iniciar sesión.", ...vacio };
  // El permiso «importar» lo asigna el administrador; se valida aquí en el servidor (no basta con ocultar el botón).
  const sinPermiso = errorSinPermiso(scope, "importar");
  if (sinPermiso) return { ok: false, message: sinPermiso, ...vacio };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Selecciona un archivo CSV.", ...vacio };
  if (file.size > MAX_BYTES) return { ok: false, message: "El archivo supera los 2 MB.", ...vacio };

  const rows = parseCSV(await file.text());
  if (rows.length < 2) return { ok: false, message: "El archivo no tiene filas de datos.", ...vacio };
  if (rows.length - 1 > MAX_FILAS) return { ok: false, message: `Máximo ${MAX_FILAS} filas por archivo.`, ...vacio };

  // Mapear columnas
  const colIndex: Record<string, number> = {};
  rows[0].forEach((h, i) => {
    const campo = ALIASES[norm(h)];
    if (campo && !(campo in colIndex)) colIndex[campo] = i;
  });
  const faltan = ["nombre", "rut", "carrera"].filter((c) => !(c in colIndex));
  if (faltan.length) {
    return { ok: false, message: `Faltan columnas obligatorias: ${faltan.join(", ")}.`, ...vacio };
  }
  const get = (r: string[], campo: string) => (campo in colIndex ? (r[colIndex[campo]] ?? "").trim() : "");
  const tieneModCols = "modalidad" in colIndex || "asistenciaMinima" in colIndex;

  // Catálogo de carreras (sin distinguir mayúsculas ni tildes): el CSV puede escribirla distinto y se usa el nombre oficial.
  const catalogo = new Map<string, string>((await prisma.carrera.findMany({ select: { nombre: true } })).map((c: { nombre: string }): [string, string] => [norm(c.nombre), c.nombre]));
  const permitidas = scope.carreras === null ? null : new Set(scope.carreras);
  const carrerasNuevas = new Set<string>(); // solo las puede crear el administrador

  type MateriaData = {
    nombre: string; modalidad?: string | null; asistenciaMinima?: number | null;
    asistencia?: number; rendimiento?: string; evaluacionesPerdidas?: number;
  };
  type StudentData = {
    rut: string; nombre: string; matricula: string; carrera: string; email: string | null; telefono: string | null;
    riesgoManual: string | null; abandono: boolean; materias: Map<string, MateriaData>;
  };

  const errores: ImportResult["errores"] = [];
  const porRut = new Map<string, StudentData>(); // el RUT identifica al estudiante; los datos personales de la última fila ganan y las materias se acumulan

  rows.slice(1).forEach((r, i) => {
    const fila = i + 2; // contando el encabezado como fila 1
    const nombre = get(r, "nombre"), matricula = get(r, "matricula"), carreraRaw = get(r, "carrera"), rutRaw = get(r, "rut");
    if (!nombre || !rutRaw || !carreraRaw) return errores.push({ fila, motivo: "Nombre, RUT y carrera son obligatorios." });
    const rut = normalizeRut(rutRaw);
    if (!rut) return errores.push({ fila, motivo: `RUT "${rutRaw}" inválido (revisa el dígito verificador; ej. 12.345.678-5).` });
    if (esRutListaNegra(rut)) return errores.push({ fila, motivo: `RUT "${rutRaw}" no es asignable (RUT de prueba o con dígitos repetidos/secuenciales).` });

    // Carrera: debe existir en el catálogo (el administrador la crea sola) y ser de las que el usuario atiende.
    let carrera = catalogo.get(norm(carreraRaw));
    if (!carrera) {
      if (!scope.isAdmin) return errores.push({ fila, motivo: `La carrera "${carreraRaw}" no está en el catálogo. Pídele al administrador que la agregue.` });
      carrera = carreraRaw.replace(/\s+/g, " ").trim();
      catalogo.set(norm(carrera), carrera);
      carrerasNuevas.add(carrera);
    }
    if (permitidas && !permitidas.has(carrera)) return errores.push({ fila, motivo: `No tienes asignada la carrera "${carrera}".` });

    const rendRaw = norm(get(r, "rendimiento"));
    if (rendRaw && !RENDIMIENTOS.includes(rendRaw)) return errores.push({ fila, motivo: `Rendimiento "${get(r, "rendimiento")}" inválido (alto, medio o bajo).` });

    const riesgoRaw = norm(get(r, "riesgoManual"));
    if (riesgoRaw && !RIESGOS.includes(riesgoRaw)) return errores.push({ fila, motivo: `Riesgo "${get(r, "riesgoManual")}" inválido (verde, amarillo o rojo).` });

    const modRaw = norm(get(r, "modalidad"));
    const modalidad = modRaw ? MODALIDAD_ALIASES[modRaw] : null;
    if (modRaw && !modalidad) return errores.push({ fila, motivo: `Tipo de materia "${get(r, "modalidad")}" inválido (electiva, práctica, semipresencial, online u otra).` });
    const minRaw = get(r, "asistenciaMinima").replace("%", "").replace(",", ".").trim();
    let asistenciaMinima: number | null = null;
    if (modalidad === "online") asistenciaMinima = null;
    else if (modalidad && modalidad !== "otra") asistenciaMinima = MODALIDADES.find((m) => m.value === modalidad)!.min;
    else if (minRaw !== "") {
      const n = Number(minRaw);
      if (!Number.isFinite(n) || n < 0 || n > 100) return errores.push({ fila, motivo: `Asistencia mínima "${get(r, "asistenciaMinima")}" inválida (porcentaje entre 0 y 100).` });
      asistenciaMinima = Math.round(n * 10) / 10;
    }

    const asisRaw = get(r, "asistencia").replace("%", "").replace(",", ".").trim(), evals = get(r, "evaluacionesPerdidas");
    const asis = asisRaw === "" ? null : Number(asisRaw);
    if (asis !== null && (!Number.isFinite(asis) || asis < 0 || asis > 100)) return errores.push({ fila, motivo: `Asistencia "${get(r, "asistencia")}" inválida (porcentaje entre 0 y 100).` });
    if (evals && !/^\d+$/.test(evals)) return errores.push({ fila, motivo: "Evaluaciones no rendidas debe ser un número entero ≥ 0." });

    const email = get(r, "email");
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return errores.push({ fila, motivo: `Email "${email}" inválido.` });

    // ¿Esta fila trae una materia? Sí si tiene nombre de materia o cualquier dato propio de una materia.
    const nombreMateria = get(r, "materia").replace(/\s+/g, " ");
    const traeDatosMateria = !!(modRaw || minRaw || asisRaw || rendRaw || evals);
    let materia: MateriaData | null = null;
    if (nombreMateria || traeDatosMateria) {
      materia = {
        nombre: nombreMateria || "General",
        // Lo que el CSV no trae (columna ausente o celda vacía) no se toca en una materia que ya existe.
        ...(tieneModCols ? { modalidad: modalidad ?? (asistenciaMinima !== null ? "otra" : null), asistenciaMinima } : {}),
        ...(asis !== null ? { asistencia: Math.round(asis * 10) / 10 } : {}),
        ...(rendRaw ? { rendimiento: rendRaw } : {}),
        ...(evals ? { evaluacionesPerdidas: Number(evals) } : {}),
      };
    }

    const prev = porRut.get(rut);
    const materias = prev?.materias ?? new Map<string, MateriaData>();
    if (materia) materias.set(materia.nombre.toLowerCase(), materia); // misma materia repetida: gana la última fila
    porRut.set(rut, {
      rut, nombre, matricula: matricula || prev?.matricula || "", carrera,
      email: email || null,
      telefono: get(r, "telefono") || null,
      riesgoManual: riesgoRaw || null,
      abandono: esSi(get(r, "abandono")),
      materias,
    });
  });

  const datos = [...porRut.values()];

  // Un RUT que ya existe en una carrera que el coordinador no atiende no se puede tocar.
  const existentesRows = await prisma.student.findMany({ where: { rut: { in: datos.map((d) => d.rut) } }, select: { rut: true, carrera: true, deletedAt: true } });
  const existentes = new Map<string, string>(existentesRows.map((s: { rut: string; carrera: string }): [string, string] => [s.rut, s.carrera]));
  const eliminados = new Set(existentesRows.filter((s: { deletedAt: Date | null }) => s.deletedAt).map((s: { rut: string }) => s.rut));
  const aImportar = datos.filter((d) => {
    // Un estudiante eliminado (soft delete) no se actualiza ni se vuelve a crear desde el CSV: hay que restaurarlo.
    if (eliminados.has(d.rut)) {
      errores.push({ fila: 0, motivo: `El RUT ${formatRut(d.rut)} corresponde a un estudiante eliminado; no se importó. Restáuralo desde Estudiantes → Eliminados.` });
      return false;
    }
    const carreraActual = existentes.get(d.rut);
    if (carreraActual !== undefined && permitidas && !permitidas.has(carreraActual)) {
      errores.push({ fila: 0, motivo: `El RUT ${formatRut(d.rut)} ya existe en una carrera que no atiendes; no se modificó.` });
      return false;
    }
    return true;
  });

  let nMaterias = 0;
  try {
    if (carrerasNuevas.size) {
      await prisma.carrera.createMany({ data: [...carrerasNuevas].map((nombre) => ({ nombre })), skipDuplicates: true });
    }
    for (let i = 0; i < aImportar.length; i += 20) {
      await prisma.$transaction(
        async (tx) => {
          for (const { materias, matricula, ...d } of aImportar.slice(i, i + 20)) {
            // Si el CSV no trae matrícula, un estudiante nuevo usa su RUT como matrícula y uno existente conserva la suya.
            const st = await tx.student.upsert({
              where: { rut: d.rut },
              create: { ...d, matricula: matricula || d.rut },
              update: { ...d, ...(matricula ? { matricula } : {}) },
              select: { rut: true },
            });
            for (const m of materias.values()) {
              await tx.materia.upsert({
                where: { studentRut_nombre: { studentRut: st.rut, nombre: m.nombre } },
                create: { studentRut: st.rut, ...m },
                update: m,
              });
              nMaterias++;
            }
          }
        },
        { timeout: 30_000 }
      );
    }
  } catch (e) {
    console.error("Error importando CSV", e);
    return { ok: false, message: "Error al guardar en la base de datos. No se completó la importación.", ...vacio, errores };
  }

  revalidatePath("/estudiantes");
  revalidatePath("/");
  revalidatePath("/alertas");
  revalidatePath("/admin/usuarios");

  const actualizados = aImportar.filter((d) => existentes.has(d.rut)).length;
  await registrarBitacora({
    tipo: "importacion", accion: "importó",
    titulo: `Importación de estudiantes desde CSV (${file.name})`,
    detalle: [
      `Estudiantes creados: ${aImportar.length - actualizados} · actualizados: ${actualizados} · materias guardadas: ${nMaterias}`,
      carrerasNuevas.size && `Carreras nuevas: ${[...carrerasNuevas].join(", ")}`,
      errores.length && `Filas con error u omitidas: ${errores.length}`,
    ].filter(Boolean).join("\n"),
    actor: scope,
  });
  return { ok: true, creados: aImportar.length - actualizados, actualizados, materias: nMaterias, errores };
}
