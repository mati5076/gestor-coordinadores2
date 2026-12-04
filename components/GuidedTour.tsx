"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { SessionUser } from "@/components/AppShell";

// ============================================================================
// Tour guiado. Recorre la página explicando cada zona: resalta el elemento con un foco y muestra
// una tarjeta con la explicación. Puede cambiar de página solo (cada paso dice en qué ruta ocurre)
// y, en el celular, abre el menú lateral cuando el paso lo necesita.
//
//  · Aparece solo la primera vez que una cuenta entra desde un navegador (se recuerda en localStorage).
//  · Se vuelve a ver con el botón "Ver tour guiado" del Panel general (components/TourLauncher.tsx),
//    que dispara el evento "tour:start".
//  · Cada paso lleva a la sección (página) de la que habla, se desplaza hasta la zona y la resalta.
//  · Para agregar un paso: pon data-tour="mi-zona" en el elemento y suma un objeto a buildSteps().
// ============================================================================

type Placement = "right" | "bottom" | "top" | "center";
type Side = Placement | "none";

type Step = {
  id: string;
  /** Página donde ocurre el paso; si estás en otra, el tour te lleva. */
  route: string;
  /** Selector CSS del elemento a resaltar. Sin selector = tarjeta centrada. */
  target?: string;
  placement?: Placement;
  /** En pantallas chicas el menú está oculto: abrirlo para este paso. */
  openNav?: boolean;
  title: string;
  body: React.ReactNode;
};

const t = (name: string) => `[data-tour="${name}"]`;

/** Nombre e ícono de cada sección (los mismos del menú lateral) para rotular cada paso. */
const SECTIONS: Record<string, { label: string; glyph: string }> = {
  "/": { label: "Panel general", glyph: "◧" },
  "/estudiantes": { label: "Estudiantes", glyph: "◍" },
  "/atenciones": { label: "Atenciones", glyph: "✎" },
  "/alertas": { label: "Alertas", glyph: "⚑" },
  "/configuracion": { label: "Configuración", glyph: "⚙" },
  "/admin/usuarios": { label: "Administración", glyph: "☰" },
  "/admin/bitacora": { label: "Administración · Bitácora", glyph: "☷" },
};

function buildSteps(isAdmin: boolean): Step[] {
  const steps: Step[] = [
    {
      id: "bienvenida", route: "/", placement: "center",
      title: "¡Bienvenido/a a Seguimiento! 👋",
      body: <>En un par de minutos te llevo por cada sección y te muestro dónde está cada cosa. Avanza con <b>Siguiente</b> o con las flechas del teclado, y omítelo cuando quieras. Podrás repetirlo siempre desde el Panel general.</>,
    },
    {
      id: "menu", route: "/", target: t("nav"), placement: "bottom", openNav: false,
      title: "Barra superior: los módulos",
      body: <>Arriba están los módulos principales: <b>Panel general</b>, <b>Estudiantes</b>, <b>Atenciones</b>, <b>Alertas</b>.{isAdmin && <> Como administrador también ves <b>Configuración</b> y <b>Administración</b> (con las <b>fichas y reportes</b> descargables y la <b>Bitácora</b>).</>} El módulo en el que estás se resalta en rojo. A la derecha está el botón para cambiar entre <b>modo normal y modo oscuro</b>.</>,
    },
    {
      id: "submenu", route: "/", target: t("subnav"), placement: "right", openNav: true,
      title: "Menú lateral: las opciones del módulo",
      body: <>Cambia solo según el módulo elegido arriba. En <b>Estudiantes</b> y <b>Atenciones</b> puedes ver la información <b>por área</b>, <b>por carrera</b> y por estudiante. Con el botón de las flechas lo contraes o lo expandes.</>,
    },
    {
      id: "cuenta", route: "/", target: t("user"), placement: "right", openNav: true,
      title: "Tu cuenta",
      body: <>Abajo del menú lateral ves con qué usuario iniciaste sesión. El botón de la derecha cierra tu sesión.</>,
    },
    {
      id: "kpis", route: "/", target: t("dash-riesgo"), placement: "bottom",
      title: "Los indicadores clave",
      body: <>Estudiantes <b>en riesgo</b>, casos cerrados y resolución en el primer contacto. El riesgo se calcula solo con la asistencia de cada materia, el rendimiento, las evaluaciones no rendidas y los casos abiertos. Si a un alumno le faltan <b>4 puntos o menos</b> para el mínimo de asistencia queda en riesgo medio, salvo que tenga más de 2 evaluaciones no rendidas.</>,
    },
    {
      id: "gestion", route: "/", target: t("dash-gestion"), placement: "bottom",
      title: "Indicadores de gestión",
      body: <>Miden cómo va la atención: atenciones por estudiante, tiempo promedio de atención y reincidencia de consultas.</>,
    },
    {
      id: "graficos", route: "/", target: t("dash-graficos"), placement: "top",
      title: "Gráficos",
      body: <>El tiempo promedio por tipo de requerimiento y el estado de los casos (abiertos, en seguimiento y cerrados), con el total al centro de la dona. Pasa el cursor por las barras y porciones para ver el detalle.</>,
    },
    {
      id: "alertas-panel", route: "/", target: t("dash-alertas"), placement: "top",
      title: "Alertas prioritarias",
      body: <>Un gráfico con las alertas vigentes por tipo y nivel de riesgo, para saber qué revisar primero (el detalle caso a caso está en el módulo Alertas). Además te saldrán avisos emergentes mientras navegas, y por correo si lo activas en Configuración.</>,
    },
    {
      id: "top", route: "/", target: t("dash-top"), placement: "top",
      title: "Estudiantes con más atenciones",
      body: <>Gráfico de los estudiantes que concentran más atenciones, para detectar a tiempo los casos que se repiten.</>,
    },
    {
      id: "est-acciones", route: "/estudiantes", target: t("est-acciones"), placement: "bottom",
      title: "Agregar e importar estudiantes",
      body: <>Con <b>+ Agregar estudiante</b> creas uno nuevo (puede tener varias materias, cada una con su asistencia mínima, rendimiento y evaluaciones). Para cargar muchos juntos usa <b>Importar desde CSV</b>; ahí mismo puedes descargar la plantilla.</>,
    },
    {
      id: "est-filtros", route: "/estudiantes", target: t("est-filtros"), placement: "bottom",
      title: "Buscar, filtrar y exportar",
      body: <>Filtra por nivel de riesgo, busca por nombre, RUT, matrícula, carrera o materia, y exporta la lista a <b>Excel o CSV</b> con los filtros que tengas aplicados.</>,
    },
    {
      id: "est-tabla", route: "/estudiantes", target: t("est-tabla"), placement: "top",
      title: "Tu lista de estudiantes",
      body: <>Cada fila muestra la carrera, las materias con su asistencia (en rojo o ámbar si está bajo o cerca del mínimo) y el riesgo. <b>Editar</b> cambia sus datos y materias, <b>Eliminar</b> (si tienes el permiso) lo envía a «Eliminados», de donde se puede restaurar con su historial, y <b>Ver ficha</b> abre su historial completo.</>,
    },
    {
      id: "aten-nueva", route: "/atenciones", target: t("topbar"), placement: "bottom",
      title: "Registrar una atención",
      body: <>Con <b>Nueva atención</b> registras cada atención: estudiante, tipo, tema, observaciones, acuerdos y fecha de seguimiento. Incluye un <b>cronómetro</b> para medir la duración sin anotarla a mano.</>,
    },
    {
      id: "aten-filtros", route: "/atenciones", target: t("aten-filtros"), placement: "bottom",
      title: "Buscar atenciones",
      body: <>Busca por RUT, estudiante o tema, y filtra por estado: <b>abierto</b>, <b>en seguimiento</b> o <b>cerrado</b>.</>,
    },
    {
      id: "aten-tabla", route: "/atenciones", target: t("aten-tabla"), placement: "top",
      title: "Historial de atenciones",
      body: <>Todo lo atendido, con fecha, tipo, tema, duración, responsable y estado. Haz clic en el nombre del estudiante para abrir su ficha, donde puedes editar o cerrar cada atención.</>,
    },
    {
      id: "alertas-kpis", route: "/alertas", target: t("alertas-kpis"), placement: "bottom",
      title: "Resumen de alertas",
      body: <>Cuántos estudiantes tienen alerta y cuántos están en riesgo alto y medio.</>,
    },
    {
      id: "alertas-lista", route: "/alertas", target: t("alertas-filtros"), placement: "bottom",
      title: "Filtra y actúa",
      body: <>Filtra por nivel o busca por nombre. Cada tarjeta resume los motivos (asistencia, rendimiento, evaluaciones, casos sin seguimiento) y te deja abrir la <b>ficha</b> o registrar una atención al instante con <b>+ Atender</b>.</>,
    },
  ];

  if (isAdmin) {
    steps.push(
      {
        id: "config", route: "/configuracion", target: t("config-card"), placement: "bottom",
        title: "Alertas por correo",
        body: <>Activa el envío de un correo cuando un estudiante entra en riesgo y define a qué dirección llega. Puedes enviar un correo de prueba para comprobar que funciona.{isAdmin && <> Más abajo puedes activar el envío a <b>todos los coordinadores</b>: cada uno recibe solo las alertas de sus áreas y carreras, y tú recibes todas.</>}</>,
      },
      {
        id: "admin", route: "/admin/usuarios", target: t("topbar"), placement: "bottom",
        title: "Administración (solo tú)",
        body: <>Crea y habilita cuentas de coordinadores, administra el <b>catálogo de carreras</b> y asigna a cada coordinador las carreras que puede ver y atender. Al final del menú lateral está la <b>Bitácora</b>.</>,
      },
      {
        id: "bitacora", route: "/admin/bitacora", target: t("topbar"), placement: "bottom",
        title: "Bitácora (solo tú)",
        body: <>Registro cronológico de todo lo que ocurre: atenciones, estudiantes creados o eliminados, importaciones y cambios de cuentas. Filtra por tipo o por estudiante.</>,
      }
    );
  }

  steps.push({
    id: "fin", route: "/", target: t("tour-launcher"), placement: "bottom",
    title: "¡Listo, ya conoces la página! 🎉",
    body: <>Cuando quieras repetir este recorrido, usa el botón <b>Ver tour guiado</b> del Panel general.</>,
  });
  return steps;
}

type Box = { top: number; left: number; width: number; height: number };
type Pos = { top: number; left: number; side: Side; arrow: number };

const PAD = 8; // aire alrededor del elemento resaltado
const GAP = 16; // distancia entre el foco y la tarjeta
const MARGIN = 12; // margen mínimo con el borde de la pantalla
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/** Elige dónde poner la tarjeta (y hacia dónde apunta su flecha): el lado preferido si cabe; si no, otro. */
function placePopover(box: Box | null, pref: Placement, pw: number, ph: number, vw: number, vh: number): Pos {
  const center: Pos = { top: Math.max(MARGIN, (vh - ph) / 2), left: Math.max(MARGIN, (vw - pw) / 2), side: "none", arrow: 0 };
  if (!box || pref === "center") return center;

  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const order: Placement[] = [pref, "bottom", "top", "right"].filter((v, i, a) => a.indexOf(v as Placement) === i) as Placement[];
  for (const side of order) {
    if (side === "bottom") {
      const top = box.top + box.height + PAD + GAP;
      if (top + ph <= vh - MARGIN) {
        const left = clamp(cx - pw / 2, MARGIN, vw - pw - MARGIN);
        return { top, left, side: "bottom", arrow: clamp(cx - left, 26, pw - 26) };
      }
    } else if (side === "top") {
      const top = box.top - PAD - GAP - ph;
      if (top >= MARGIN) {
        const left = clamp(cx - pw / 2, MARGIN, vw - pw - MARGIN);
        return { top, left, side: "top", arrow: clamp(cx - left, 26, pw - 26) };
      }
    } else if (side === "right") {
      const left = box.left + box.width + PAD + GAP;
      if (left + pw <= vw - MARGIN) {
        const top = clamp(cy - ph / 2, MARGIN, vh - ph - MARGIN);
        return { top, left, side: "right", arrow: clamp(cy - top, 26, ph - 26) };
      }
    }
  }
  // Nada cabe (elemento muy grande): la tarjeta va abajo, sobre el elemento, sin flecha.
  return { top: Math.max(MARGIN, vh - ph - 20), left: Math.max(MARGIN, (vw - pw) / 2), side: "none", arrow: 0 };
}

/** Borde inferior de la barra fija de arriba (la del celular o la del título), para no dejar el foco tapado. */
function stickyBottom(): number {
  let b = 0;
  document.querySelectorAll<HTMLElement>(".topnav, .topbar").forEach((el) => {
    if (getComputedStyle(el).position === "sticky") b = Math.max(b, el.getBoundingClientRect().bottom);
  });
  return b;
}

/** A qué altura hay que desplazar la página para que el elemento del paso quede bien a la vista junto a su tarjeta. */
function scrollGoal(el: Element, placement: Placement, popH: number): number | null {
  // Lo que está en el menú lateral o en la barra del título no necesita desplazar (salvo volver arriba).
  if (el.closest(".sidebar, .topnav")) return null;
  if (el.closest(".topbar")) return 0;
  const vh = window.innerHeight;
  const top = stickyBottom();
  const r = el.getBoundingClientRect();
  const abs = r.top + window.scrollY;
  const room = popH + PAD + GAP + 24; // lo que ocupa la tarjeta junto al elemento
  const free = vh - top - 24;
  let y: number;
  if (r.height + room > free) {
    y = abs - top - 20; // muy alto: se alinea arriba y la tarjeta se superpone abajo
  } else if (placement === "top") {
    y = abs + r.height - (vh - 28); // la tarjeta va arriba: el elemento queda abajo
  } else {
    y = abs - top - 24; // la tarjeta va abajo: el elemento queda arriba
  }
  const max = document.documentElement.scrollHeight - vh;
  return clamp(y, 0, Math.max(0, max));
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Espera a que termine el desplazamiento suave (la posición deja de cambiar). */
async function waitScrollEnd(isCancelled: () => boolean) {
  let last = window.scrollY, stable = 0;
  for (let i = 0; i < 30 && !isCancelled(); i++) {
    await sleep(50);
    if (Math.abs(window.scrollY - last) < 1) { if (++stable >= 3) return; } else stable = 0;
    last = window.scrollY;
  }
}

export default function GuidedTour({ user }: { user: SessionUser | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const steps = useMemo(() => buildSteps(!!user?.isAdmin), [user?.isAdmin]);

  const [active, setActive] = useState(false);
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false); // ¿ya se llegó a la sección y se encontró el elemento del paso?
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 1200, h: 800 });
  const [popH, setPopH] = useState(250);
  const popRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const autoTried = useRef(false);
  const popHRef = useRef(popH);
  popHRef.current = popH;

  const step = steps[Math.min(idx, steps.length - 1)];
  const storageKey = user ? `tour-visto:${user.email}` : "";

  const sendNav = (open: boolean) => window.dispatchEvent(new CustomEvent("tour:nav", { detail: { open } }));

  const close = useCallback(() => {
    setActive(false);
    sendNav(false);
    try { if (storageKey) localStorage.setItem(storageKey, "1"); } catch { /* sin almacenamiento: no se recuerda */ }
  }, [storageKey]);

  const next = useCallback(() => (idx >= steps.length - 1 ? close() : setIdx((i) => i + 1)), [idx, steps.length, close]);
  const prev = useCallback(() => setIdx((i) => Math.max(0, i - 1)), []);

  // Repetir el tour: lo pide el botón del Panel general.
  useEffect(() => {
    const start = () => { setIdx(0); setReady(false); setBox(null); setActive(true); };
    window.addEventListener("tour:start", start);
    return () => window.removeEventListener("tour:start", start);
  }, []);

  // Primera vez: arranca solo al entrar al Panel general.
  useEffect(() => {
    if (!user || autoTried.current || pathname !== "/") return;
    autoTried.current = true;
    let visto = true;
    try { visto = localStorage.getItem(storageKey) === "1"; } catch { /* sin almacenamiento: no insistimos */ }
    if (visto) return;
    const timer = setTimeout(() => { setIdx(0); setReady(false); setActive(true); }, 900);
    return () => clearTimeout(timer);
  }, [user, pathname, storageKey]);

  // Medir el elemento del paso (en coordenadas de la ventana).
  const measure = useCallback(() => {
    setView((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
    const el = step.target ? document.querySelector(step.target) : null;
    if (!el) { setBox((b) => (b === null ? b : null)); return; }
    const r = el.getBoundingClientRect();
    // Solo la parte visible: un elemento más alto que la pantalla no debe estirar el foco.
    const top = Math.max(r.top, 0), left = Math.max(r.left, 0);
    const bottom = Math.min(r.bottom, window.innerHeight), right = Math.min(r.right, window.innerWidth);
    const nb = { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    setBox((b) => (b && b.top === nb.top && b.left === nb.left && b.width === nb.width && b.height === nb.height ? b : nb));
  }, [step.target]);

  // Al cambiar de paso: ir a la sección, abrir/cerrar el menú, esperar el elemento, desplazarse hasta él y recién ahí mostrarlo.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const isCancelled = () => cancelled;

    (async () => {
      if (pathname !== step.route) {
        setReady(false); // se está cambiando de sección: la tarjeta reaparece cuando cargue
        router.push(step.route);
        return;
      }
      sendNav(!!step.openNav);
      if (!step.target) { setBox(null); setReady(true); return; }

      // La página nueva puede tardar en pintar: se espera hasta ~6 s por el elemento.
      let el: Element | null = null;
      for (let i = 0; i < 60 && !cancelled; i++) {
        el = document.querySelector(step.target);
        if (el) break;
        await sleep(100);
      }
      if (cancelled) return;
      if (!el) { setBox(null); setReady(true); return; } // no está: tarjeta centrada, sin foco

      const goal = scrollGoal(el, step.placement ?? "bottom", popHRef.current);
      if (goal !== null && Math.abs(goal - window.scrollY) > 4) {
        setReady(false); // se oculta mientras la página se desplaza a la sección
        window.scrollTo({ top: goal, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        await waitScrollEnd(isCancelled);
      } else if (step.openNav) {
        await sleep(300); // deja que termine de deslizarse el menú del celular
      }
      if (cancelled) return;
      measure();
      setReady(true);
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, idx, pathname]);

  // Mantener el foco pegado al elemento si cambia el tamaño de la ventana o algo se mueve (gráficos que cargan, menú que se desliza).
  useEffect(() => {
    if (!active || !ready) return;
    const on = () => measure();
    window.addEventListener("resize", on);
    const timer = setInterval(on, 300);
    return () => { window.removeEventListener("resize", on); clearInterval(timer); };
  }, [active, ready, measure]);

  // Mientras dura el tour la página no se desplaza con la rueda ni con el dedo: el tour la mueve solo.
  useEffect(() => {
    const layer = layerRef.current;
    if (!active || !layer) return;
    const stop = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".tour-body")) e.preventDefault(); };
    layer.addEventListener("wheel", stop, { passive: false });
    layer.addEventListener("touchmove", stop, { passive: false });
    return () => { layer.removeEventListener("wheel", stop); layer.removeEventListener("touchmove", stop); };
  }, [active, ready]);

  // Teclado: ← → y Esc.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, next, prev, close]);

  // Medir la altura real de la tarjeta para ubicarla bien, y dejar el foco en "Siguiente".
  useEffect(() => {
    if (active && ready && popRef.current) setPopH(popRef.current.offsetHeight);
  }, [active, ready, idx, view.w]);
  useEffect(() => {
    if (active && ready) nextRef.current?.focus({ preventScroll: true });
  }, [active, ready, idx]);

  if (!active || !user) return null;

  const section = SECTIONS[step.route] ?? SECTIONS["/"];
  const centered = !step.target || step.placement === "center";
  const pw = Math.min(centered ? 420 : 380, view.w - 24);
  const pos = placePopover(box, step.placement ?? "bottom", pw, popH, view.w, view.h);
  const ultimo = idx >= steps.length - 1;
  const showSpot = !!box && ready;

  return (
    <div className="tour-layer" ref={layerRef}>
      {/* Capa que bloquea los clics sobre la página mientras dura el tour */}
      <div className={`tour-block ${showSpot ? "" : "tour-dim"}`} onClick={(e) => e.stopPropagation()} />
      {showSpot && box && (
        <div
          className="tour-spot"
          style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
        />
      )}
      {!ready && (
        <div className="tour-loading" role="status">
          <span className="tour-spinner" aria-hidden="true" />
          Llevándote a <b>{section.label}</b>…
        </div>
      )}
      {ready && (
        <div
          ref={popRef}
          className={`tour-pop side-${pos.side}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-title"
          style={{ top: pos.top, left: pos.left, width: pw }}
        >
          {pos.side !== "none" && (
            <span className="tour-arrow" aria-hidden="true" style={pos.side === "right" ? { top: pos.arrow } : { left: pos.arrow }} />
          )}
          <div className="tour-head">
            <span className="tour-chip"><span className="tour-glyph" aria-hidden="true">{section.glyph}</span>{section.label}</span>
            <span className="tour-count">{idx + 1} de {steps.length}</span>
          </div>
          <h2 id="tour-title">{step.title}</h2>
          <div className="tour-body">{step.body}</div>
          <div className="tour-actions">
            <button type="button" className="tour-skip" onClick={close}>{ultimo ? "Cerrar" : "Omitir tour"}</button>
            <span style={{ flex: 1 }} />
            {idx > 0 && <button type="button" className="btn btn-sm" onClick={prev}>← Anterior</button>}
            <button type="button" ref={nextRef} className="btn btn-sm btn-primary" onClick={next}>{ultimo ? "Finalizar ✓" : "Siguiente →"}</button>
          </div>
          <div className="tour-progress" aria-hidden="true"><span style={{ width: `${((idx + 1) / steps.length) * 100}%` }} /></div>
        </div>
      )}
    </div>
  );
}
