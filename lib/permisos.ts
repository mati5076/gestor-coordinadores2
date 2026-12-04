// ============================================================================
// Permisos granulares de los coordinadores. Los asigna o revoca el administrador en
// Administración → Permisos de coordinadores. El administrador siempre puede todo.
// Archivo puro (sin imports de servidor): se usa también desde componentes cliente.
// ============================================================================

export type PermisoClave = "eliminar" | "importar" | "exportar";

export const PERMISOS: { clave: PermisoClave; label: string; desc: string }[] = [
  { clave: "eliminar", label: "Eliminar y restaurar estudiantes o casos", desc: "Puede eliminar (y restaurar) estudiantes y atenciones de sus carreras." },
  { clave: "importar", label: "Importar archivos CSV", desc: "Puede cargar estudiantes desde un archivo CSV." },
  { clave: "exportar", label: "Exportar a Excel o CSV", desc: "Puede descargar la lista de estudiantes en Excel o CSV." },
];

/** Bloques del panel general que el administrador puede ocultarle a un coordinador. */
export const PANEL_BLOQUES = [
  { clave: "riesgo", label: "Estudiantes en riesgo", grupo: "Indicadores" },
  { clave: "cerrados", label: "Casos cerrados", grupo: "Indicadores" },
  { clave: "primerContacto", label: "Resolución en 1er contacto", grupo: "Indicadores" },
  { clave: "atencionesPorEstudiante", label: "Atenciones por estudiante", grupo: "Indicadores" },
  { clave: "tiempoPromedio", label: "Tiempo promedio de atención", grupo: "Indicadores" },
  { clave: "reincidencia", label: "Reincidencia de consultas", grupo: "Indicadores" },
  { clave: "graficoTiempo", label: "Gráfico: tiempo promedio por tipo", grupo: "Estadísticas" },
  { clave: "graficoEstado", label: "Gráfico: estado de los casos", grupo: "Estadísticas" },
  { clave: "graficoAlertas", label: "Gráfico: alertas prioritarias", grupo: "Estadísticas" },
  { clave: "graficoTop", label: "Gráfico: estudiantes con más atenciones", grupo: "Estadísticas" },
] as const;

export type PanelClave = (typeof PANEL_BLOQUES)[number]["clave"];

export type Permisos = Record<PermisoClave, boolean> & {
  /** Claves de PANEL_BLOQUES que NO se le muestran. */
  panelOcultos: PanelClave[];
};

/** El administrador: todo permitido, nada oculto. */
export const PERMISOS_ADMIN: Permisos = { eliminar: true, importar: true, exportar: true, panelOcultos: [] };

/** Lee la columna `User.panelOcultos` ("riesgo,graficoTop") ignorando claves desconocidas. */
export function parseOcultos(raw: string | null | undefined): PanelClave[] {
  const validas = new Set<string>(PANEL_BLOQUES.map((b) => b.clave));
  return [...new Set((raw ?? "").split(",").map((x) => x.trim()).filter((x) => validas.has(x)))] as PanelClave[];
}

export const serializeOcultos = (claves: string[]) => parseOcultos(claves.join(",")).join(",");

export function permisosDeUsuario(u: { permEliminar: boolean; permImportar: boolean; permExportar: boolean; panelOcultos: string }): Permisos {
  return { eliminar: u.permEliminar, importar: u.permImportar, exportar: u.permExportar, panelOcultos: parseOcultos(u.panelOcultos) };
}

export const MENSAJE_SIN_PERMISO: Record<PermisoClave, string> = {
  eliminar: "No tienes permiso para eliminar ni restaurar. Pídeselo al administrador.",
  importar: "No tienes permiso para importar archivos. Pídeselo al administrador.",
  exportar: "No tienes permiso para exportar. Pídeselo al administrador.",
};
