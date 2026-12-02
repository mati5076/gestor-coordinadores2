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
//  · Para agregar un paso: pon data-tour="mi-zona" en el elemento y suma un objeto a buildSteps().
// ============================================================================

type Placement = "right" | "bottom" | "top" | "center";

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

function buildSteps(isAdmin: boolean): Step[] {
  const steps: Step[] = [
    {
      id: "bienvenida", route: "/", placement: "center",
      title: "¡Bienvenido/a a Seguimiento! 👋",
      body: <>En un par de minutos te muestro dónde está cada cosa. Avanza con <b>Siguiente</b> o con las flechas del teclado, y omítelo cuando quieras. Podrás repetirlo siempre desde el Panel general.</>,
    },
    {
      id: "menu", route: "/", target: t("nav"), placement: "right", openNav: true,
      title: "Menú lateral",
      body: <>Desde aquí te mueves por toda la página: <b>Panel general</b>, <b>Estudiantes</b>, <b>Atenciones</b>, <b>Alertas</b> y <b>Configuración</b>.{isAdmin && <> Como administrador también ves <b>Administración</b> y <b>Bitácora</b>.</>}</>,
    },
    {
      id: "cuenta", route: "/", target: t("user"), placement: "right", openNav: true,
      title: "Tu cuenta",
      body: <>Abajo ves con qué usuario iniciaste sesión. El botón de la derecha cierra tu sesión.</>,
    },
    {
      id: "resumen", route: "/", target: t("dash-hero"), placement: "bottom",
      title: "Tu resumen del día",
      body: <>Un saludo con lo más urgente: cuántos estudiantes necesitan seguimiento y cuántos seguimientos están vencidos. Debajo tienes accesos rápidos para <b>registrar una atención</b>, ir a Estudiantes o ver las Alertas.</>,
    },
    {
      id: "kpis", route: "/", target: t("dash-riesgo"), placement: "bottom",
      title: "Los 4 números clave",
      body: <>Estudiantes registrados, <b>riesgo alto</b> (rojo), <b>riesgo medio</b> (amarillo) y casos activos. Haz clic en cualquiera para ir a su detalle. El riesgo se calcula solo con la asistencia de cada materia, el rendimiento, las evaluaciones no rendidas y los casos abiertos. Si a un alumno le faltan <b>4 puntos o menos</b> para el mínimo de asistencia queda en riesgo medio, salvo que tenga más de 2 evaluaciones no rendidas.</>,
    },
    {
      id: "gestion", route: "/", target: t("dash-gestion"), placement: "top",
      title: "Indicadores de gestión",
      body: <>Miden cómo va la atención: casos cerrados, resolución en el primer contacto, cumplimiento de seguimientos, reincidencia, tiempos promedio y abandono entre alumnos en riesgo. Las barras muestran el avance de un vistazo.</>,
    },
    {
      id: "alertas-panel", route: "/", target: t("dash-alertas"), placement: "top",
      title: "Alertas prioritarias",
      body: <>Los estudiantes que debes atender primero, del mayor al menor riesgo. Cada uno aparece <b>una sola vez</b> con sus motivos; haz clic en su nombre para abrir su ficha. Además te saldrán avisos emergentes mientras navegas, y por correo si lo activas en Configuración.</>,
    },
    {
      id: "seguimientos", route: "/", target: t("dash-seguimientos"), placement: "top",
      title: "Próximos seguimientos",
      body: <>Los compromisos que dejaste en tus atenciones. En <b style={{ color: "#D14343" }}>rojo</b> los vencidos y en ámbar los de hoy. Cuando cierras el caso dejan de aparecer.</>,
    },
    {
      id: "graficos", route: "/", target: t("dash-graficos"), placement: "top",
      title: "Gráficos",
      body: <>La distribución de riesgo de tus estudiantes y el estado de los casos (abiertos, en seguimiento y cerrados), con el total al centro de cada dona.</>,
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
      body: <>Cada fila muestra la carrera, las materias con su asistencia (en rojo o ámbar si está bajo o cerca del mínimo) y el riesgo. <b>Editar</b> cambia sus datos y materias, <b>Eliminar</b> lo borra junto con su historial y alertas, y <b>Ver ficha</b> abre su historial completo.</>,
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
    {
      id: "config", route: "/configuracion", target: t("config-card"), placement: "bottom",
      title: "Alertas por correo",
      body: <>Activa el envío de un correo cuando un estudiante entra en riesgo y define a qué dirección llega. Puedes enviar un correo de prueba para comprobar que funciona.</>,
    },
  ];

  if (isAdmin) {
    steps.push(
      {
        id: "admin", route: "/admin/usuarios", target: t("topbar"), placement: "bottom",
        title: "Administración (solo tú)",
        body: <>Crea y habilita cuentas de coordinadores, administra el <b>catálogo de carreras</b> y asigna a cada coordinador las carreras que puede ver y atender.</>,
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

const PAD = 8; // aire alrededor del elemento resaltado
const GAP = 14; // distancia entre el foco y la tarjeta
const MARGIN = 12; // margen mínimo con el borde de la pantalla

/** Elige dónde poner la tarjeta: el lado preferido si cabe; si no, otro lado; si nada cabe, abajo al centro. */
function placePopover(box: Box | null, pref: Placement, pw: number, ph: number, vw: number, vh: number) {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  const center = { top: Math.max(MARGIN, (vh - ph) / 2), left: Math.max(MARGIN, (vw - pw) / 2) };
  if (!box || pref === "center") return center;

  const order: Placement[] = [pref, "bottom", "top", "right"].filter((v, i, a) => a.indexOf(v as Placement) === i) as Placement[];
  for (const side of order) {
    if (side === "bottom") {
      const top = box.top + box.height + PAD + GAP;
      if (top + ph <= vh - MARGIN) return { top, left: clamp(box.left + box.width / 2 - pw / 2, MARGIN, vw - pw - MARGIN) };
    } else if (side === "top") {
      const top = box.top - PAD - GAP - ph;
      if (top >= MARGIN) return { top, left: clamp(box.left + box.width / 2 - pw / 2, MARGIN, vw - pw - MARGIN) };
    } else if (side === "right") {
      const left = box.left + box.width + PAD + GAP;
      if (left + pw <= vw - MARGIN) return { left, top: clamp(box.top + box.height / 2 - ph / 2, MARGIN, vh - ph - MARGIN) };
    }
  }
  // Nada cabe (elemento muy grande): la tarjeta va abajo, sobre el elemento.
  return { top: Math.max(MARGIN, vh - ph - 20), left: Math.max(MARGIN, (vw - pw) / 2) };
}

export default function GuidedTour({ user }: { user: SessionUser | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const steps = useMemo(() => buildSteps(!!user?.isAdmin), [user?.isAdmin]);

  const [active, setActive] = useState(false);
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false); // ¿ya se encontró (o se descartó) el elemento del paso?
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 1200, h: 800 });
  const [popH, setPopH] = useState(230);
  const popRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const autoTried = useRef(false);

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

  // Al cambiar de paso: ir a la página, abrir/cerrar el menú, esperar el elemento y llevarlo a la vista.
  useEffect(() => {
    if (!active) return;
    if (pathname !== step.route) {
      setReady(false); // se está cambiando de página: la tarjeta reaparece cuando cargue
      router.push(step.route);
      return;
    }
    sendNav(!!step.openNav);
    if (!step.target) { setBox(null); setReady(true); return; }

    const selector = step.target;
    const encontrar = () => {
      const el = document.querySelector(selector);
      if (!el) return false;
      if (!step.openNav) {
        const r = el.getBoundingClientRect();
        const alto = r.height > window.innerHeight * 0.6;
        const y = alto ? r.top + window.scrollY - 90 : r.top + window.scrollY - (window.innerHeight - r.height) / 2;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
      measure();
      setReady(true);
      return true;
    };
    if (encontrar()) return;

    let tries = 0;
    const timer = setInterval(() => {
      if (encontrar()) clearInterval(timer);
      else if (++tries > 40) {
        // La página tardó demasiado o el elemento no está: se muestra la tarjeta centrada, sin foco.
        clearInterval(timer);
        setBox(null);
        setReady(true);
      }
    }, 100);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, idx, pathname]);

  // Mantener el foco pegado al elemento mientras hay scroll, cambio de tamaño o animaciones del menú.
  useEffect(() => {
    if (!active || !ready) return;
    const on = () => measure();
    window.addEventListener("scroll", on, true);
    window.addEventListener("resize", on);
    const timer = setInterval(on, 250);
    return () => { window.removeEventListener("scroll", on, true); window.removeEventListener("resize", on); clearInterval(timer); };
  }, [active, ready, measure]);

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

  const pw = Math.min(360, view.w - 24);
  const pos = placePopover(box, step.placement ?? "bottom", pw, popH, view.w, view.h);
  const ultimo = idx >= steps.length - 1;

  return (
    <div className="tour-layer">
      {/* Capa que bloquea los clics sobre la página mientras dura el tour */}
      <div className={`tour-block ${box ? "" : "tour-dim"}`} onClick={(e) => e.stopPropagation()} />
      {box && ready && (
        <div
          className="tour-spot"
          style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
        />
      )}
      {ready && (
        <div
          ref={popRef}
          className="tour-pop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-title"
          style={{ top: pos.top, left: pos.left, width: pw }}
        >
          <div className="tour-progress" aria-hidden="true"><span style={{ width: `${((idx + 1) / steps.length) * 100}%` }} /></div>
          <div className="tour-step">Paso {idx + 1} de {steps.length}</div>
          <h2 id="tour-title">{step.title}</h2>
          <div className="tour-body">{step.body}</div>
          <div className="tour-actions">
            <button type="button" className="tour-skip" onClick={close}>{ultimo ? "Cerrar" : "Omitir tour"}</button>
            <span style={{ flex: 1 }} />
            {idx > 0 && <button type="button" className="btn btn-sm" onClick={prev}>← Anterior</button>}
            <button type="button" ref={nextRef} className="btn btn-sm btn-primary" onClick={next}>{ultimo ? "Finalizar ✓" : "Siguiente →"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
