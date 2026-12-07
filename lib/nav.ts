// ============================================================================
// Navegación de dos niveles.
//   · NAVBAR SUPERIOR  = los módulos (NAV_MODULES).
//   · MENÚ LATERAL     = las opciones del módulo activo (module.sub).
// Cada opción lateral es una "vista" del módulo y viaja en la dirección como ?vista=…
// (la primera opción de cada módulo no lleva parámetro: es la vista por defecto).
// Este archivo es puro (sin imports de servidor) para poder usarse en componentes cliente.
// ============================================================================

import type { PermisoClave } from "@/lib/permisos";

export type IconName =
  | "grid" | "users" | "user" | "userPlus" | "userCheck" | "edit" | "bell" | "sliders" | "shield" | "fileText"
  | "layers" | "book" | "activity" | "barChart" | "pieChart" | "clock" | "checkCircle" | "alert" | "flag"
  | "mail" | "inbox" | "list" | "key" | "menu" | "chevronsLeft" | "chevronsRight" | "search" | "folder" | "trendingUp" | "history" | "sun" | "moon";

export type SubItem = {
  vista: string;
  label: string;
  icon: IconName;
  /** Ruta propia cuando la opción vive en otra página del mismo módulo (p. ej. la Bitácora dentro de Administración). */
  path?: string;
  /** Encabezado que se dibuja justo antes de esta opción, para separar grupos en el menú lateral. */
  group?: string;
  /** Solo la cuenta administradora ve esta opción. */
  adminOnly?: boolean;
  /** Solo el super administrador ve esta opción. */
  superOnly?: boolean;
  /** Solo los coordinadores (no el administrador) ven esta opción. */
  coordOnly?: boolean;
  /** Solo la ven quienes tienen este permiso (el administrador siempre lo tiene). */
  perm?: PermisoClave;
};

/** Datos mínimos del usuario para filtrar el menú. */
export type NavUser = { isAdmin?: boolean; isSuperAdmin?: boolean; permisos?: Partial<Record<PermisoClave, boolean>> } | null | undefined;

/** Opciones laterales del módulo que corresponden a este usuario (según su rol y sus permisos). */
export const subsFor = (m: NavModule, user: NavUser): SubItem[] =>
  m.sub.filter((s) => {
    if (s.adminOnly && !user?.isAdmin) return false;
    if (s.superOnly && !user?.isSuperAdmin) return false;
    if (s.coordOnly && user?.isAdmin) return false;
    if (s.perm && !user?.isAdmin && !user?.permisos?.[s.perm]) return false;
    return true;
  });

export type NavModule = {
  key: string;
  label: string;
  href: string;
  icon: IconName;
  /** Solo la cuenta administradora ve este módulo (igual que antes). */
  adminOnly?: boolean;
  /** No aparece como pestaña en la barra superior (se llega por otro lado, p. ej. «Mi perfil» desde el avatar). */
  hidden?: boolean;
  /** ¿Esta ruta pertenece al módulo? (incluye subrutas, p. ej. la ficha /estudiantes/[rut]) */
  match: (pathname: string) => boolean;
  /** Título del bloque lateral y sus opciones. */
  sideTitle: string;
  sub: SubItem[];
};

export const NAV_MODULES: NavModule[] = [
  {
    key: "panel", label: "Panel general", href: "/", icon: "grid", sideTitle: "Panel general",
    match: (p) => p === "/",
    sub: [
      { vista: "", label: "Resumen general", icon: "grid" },
      { vista: "indicadores", label: "Indicadores", icon: "activity" },
      { vista: "estadisticas", label: "Estadísticas", icon: "barChart" },
    ],
  },
  {
    key: "estudiantes", label: "Estudiantes", href: "/estudiantes", icon: "users", sideTitle: "Estudiantes",
    match: (p) => p === "/estudiantes" || p.startsWith("/estudiantes/"),
    sub: [
      { vista: "", label: "Todos los estudiantes", icon: "users" },
      { vista: "area", label: "Estudiantes por área", icon: "layers" },
      { vista: "carrera", label: "Estudiantes por carrera", icon: "book" },
      { vista: "eliminados", label: "Eliminados", icon: "history", perm: "eliminar" },
    ],
  },
  {
    key: "atenciones", label: "Atenciones", href: "/atenciones", icon: "edit", sideTitle: "Atenciones",
    match: (p) => p === "/atenciones" || p.startsWith("/atenciones/"),
    sub: [
      { vista: "", label: "Todas las atenciones", icon: "list" },
      { vista: "area", label: "Por área", icon: "layers" },
      { vista: "carrera", label: "Por carrera", icon: "book" },
      { vista: "estudiante", label: "Por estudiante", icon: "user" },
      { vista: "estado", label: "Por estado", icon: "inbox" },
    ],
  },
  {
    key: "alertas", label: "Alertas", href: "/alertas", icon: "bell", sideTitle: "Alertas",
    match: (p) => p === "/alertas",
    // Coordinadores: alertas de riesgo de sus estudiantes. El riesgo "bajo" (verde) no genera alertas, por eso no hay una opción para él.
    // Administrador: las alertas funcionan como bitácora de auditoría de lo que modifican los coordinadores
    // (más una opción para seguir viendo las alertas de riesgo). Las antiguas «alertas pendientes» se eliminaron.
    sub: [
      { vista: "", label: "Todas las alertas", icon: "bell", coordOnly: true },
      { vista: "rojo", label: "Riesgo alto", icon: "alert", coordOnly: true },
      { vista: "amarillo", label: "Riesgo medio", icon: "flag", coordOnly: true },
      { vista: "", label: "Modificaciones de coordinadores", icon: "history", adminOnly: true },
      { vista: "atenciones", label: "Atenciones", icon: "edit", adminOnly: true },
      { vista: "estudiantes", label: "Estudiantes", icon: "users", adminOnly: true },
      { vista: "importaciones", label: "Importaciones", icon: "inbox", adminOnly: true },
      { vista: "riesgo", label: "Alertas de riesgo", icon: "alert", adminOnly: true },
    ],
  },
  {
    // Los coordinadores ya no ven Configuración: solo la cuenta administradora (alertas por correo).
    key: "configuracion", label: "Configuración", href: "/configuracion", icon: "sliders", adminOnly: true, sideTitle: "Configuración",
    match: (p) => p === "/configuracion",
    // Hoy la única configuración real es el aviso de alertas por correo.
    sub: [{ vista: "", label: "Notificaciones de alertas", icon: "mail" }],
  },
  {
    key: "administracion", label: "Administración", href: "/admin/usuarios", icon: "shield", adminOnly: true, sideTitle: "Administración",
    // La Bitácora vive dentro de Administración (ya no es un módulo aparte en la barra superior).
    match: (p) => p === "/admin/usuarios" || p === "/admin/bitacora" || p === "/admin/super",
    sub: [
      { vista: "", label: "Carreras", icon: "book" },
      { vista: "coordinadores", label: "Carreras por coordinador", icon: "userCheck" },
      { vista: "permisos", label: "Permisos de coordinadores", icon: "shield" },
      { vista: "nuevo", label: "Nuevo coordinador", icon: "userPlus" },
      { vista: "cuentas", label: "Cuentas de usuarios", icon: "key" },
      { vista: "fichas", label: "Fichas y reportes", icon: "fileText" },
      { vista: "", label: "Actividad reciente", icon: "history", path: "/admin/bitacora", group: "Bitácora" },
      { vista: "usuarios", label: "Registros por usuario", icon: "users", path: "/admin/bitacora" },
      { vista: "acciones", label: "Historial de acciones", icon: "list", path: "/admin/bitacora" },
      { vista: "", label: "Administradores", icon: "userCheck", path: "/admin/super", group: "Super administrador", superOnly: true },
    ],
  },
  {
    // «Mi perfil»: se abre desde el avatar / el nombre de usuario, no desde las pestañas.
    key: "perfil", label: "Mi perfil", href: "/perfil", icon: "user", hidden: true, sideTitle: "Mi perfil",
    match: (p) => p === "/perfil",
    sub: [{ vista: "", label: "Datos y contraseña", icon: "key" }],
  },
];

export const modulesFor = (isAdmin: boolean) => NAV_MODULES.filter((m) => !m.hidden && (!m.adminOnly || isAdmin));

export const moduleForPath = (pathname: string): NavModule | undefined => NAV_MODULES.find((m) => m.match(pathname));

export const subHref = (m: NavModule, s: SubItem) => {
  const base = s.path ?? m.href;
  return s.vista ? `${base}?vista=${encodeURIComponent(s.vista)}` : base;
};

/**
 * Opción lateral activa: la que coincide con la ruta y con ?vista=. Si la vista no existe en esa ruta,
 * se usa la opción por defecto de la ruta (la que no lleva parámetro).
 */
export function activeSub(m: NavModule, pathname: string, vista: string | null | undefined, subs: SubItem[] = m.sub): SubItem | undefined {
  const v = vista ?? "";
  const enRuta = subs.filter((s) => (s.path ?? m.href) === pathname || ((s.path ?? m.href) === m.href && pathname.startsWith(`${m.href}/`)));
  return enRuta.find((s) => s.vista === v) ?? enRuta.find((s) => s.vista === "");
}

/** Arma una dirección con parámetros, omitiendo los vacíos. */
export function buildHref(path: string, params: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
