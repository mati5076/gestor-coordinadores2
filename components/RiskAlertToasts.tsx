"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import type { RiskyStudent } from "@/lib/risk-alerts";
import { notifyCoordinatorOfNewAlerts } from "@/app/configuracion/actions";

// ── Tiempos (todas las alertas se comportan igual) ─────────────────────────────
const VISIBLE_MS = 5_000; // cada alerta dura 5 segundos en pantalla
const STAGGER_MS = 120;   // las alertas de un mismo grupo entran (y salen) una tras otra, en cascada
const EXIT_MS = 420;      // duración de la animación de salida (ver .risk-toast-wrap.leaving en globals.css)
const MAX_INDIVIDUALES = 3; // si llegan más, el resto se resume en una sola tarjeta

// Qué estudiantes en riesgo ya se le mostraron a este usuario en este navegador: { rut: nivel }.
// Solo salen alertas de estudiantes NUEVOS (o que pasaron de riesgo medio a alto): al abrir la
// página o recargarla no se vuelve a avisar de los que ya se vieron. Quien sale del riesgo se
// olvida, así que si reincide vuelve a avisar.
const seenKey = (userKey: string) => `risk-alerts-seen:${userKey}`;

type Item =
  | { id: string; kind: "student"; student: RiskyStudent; escalated: boolean; delay: number }
  | { id: string; kind: "summary"; total: number; altos: number; delay: number };

const NIVEL_LABEL = { rojo: "Riesgo alto", amarillo: "Riesgo medio" } as const;

function Toast({ item, onDismiss }: { item: Item; onDismiss: (id: string) => void }) {
  // Cierre automático: el tiempo corre desde que la alerta empieza a entrar.
  useEffect(() => {
    const t = window.setTimeout(() => onDismiss(item.id), item.delay + VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [item.id, item.delay, onDismiss]);

  const style = { "--d": `${item.delay}ms`, "--life": `${VISIBLE_MS}ms` } as React.CSSProperties;

  if (item.kind === "summary") {
    return (
      <div className="risk-toast lvl-resumen" role="alert" style={style}>
        <span className="risk-toast-icon"><Icon name="bell" size={18} /></span>
        <div className="risk-toast-body">
          <span className="risk-toast-kicker">Más alertas</span>
          <b className="risk-toast-name">y {item.total} estudiante{item.total === 1 ? "" : "s"} más en riesgo</b>
          <span className="risk-toast-meta">{item.altos > 0 ? `${item.altos} con riesgo alto` : "Riesgo medio"}</span>
          <Link href="/alertas" className="risk-toast-link" onClick={() => onDismiss(item.id)}>Ver todas las alertas →</Link>
        </div>
        <button type="button" className="risk-toast-close" aria-label="Cerrar alerta" onClick={() => onDismiss(item.id)}>×</button>
        <span className="risk-toast-bar" />
      </div>
    );
  }

  const { student: s, escalated } = item;
  return (
    <div className={`risk-toast lvl-${s.nivel}`} role="alert" style={style}>
      <span className="risk-toast-icon"><Icon name="alert" size={18} /></span>
      <div className="risk-toast-body">
        <span className="risk-toast-kicker">{escalated ? "El riesgo subió a alto" : `Nuevo · ${NIVEL_LABEL[s.nivel]}`}</span>
        <b className="risk-toast-name">{s.nombre}</b>
        <span className="risk-toast-meta">{s.carrera}</span>
        <p>Alumno con riesgo, favor de hacer seguimiento.</p>
        <Link href={`/estudiantes/${s.rut}`} className="risk-toast-link" onClick={() => onDismiss(item.id)}>Ver ficha →</Link>
      </div>
      <button type="button" className="risk-toast-close" aria-label="Cerrar alerta" onClick={() => onDismiss(item.id)}>×</button>
      <span className="risk-toast-bar" />
    </div>
  );
}

export default function RiskAlertToasts({ students, userKey }: { students: RiskyStudent[]; userKey: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [leaving, setLeaving] = useState<string[]>([]);
  const leavingRef = useRef<Set<string>>(new Set());
  const memorySeen = useRef<Record<string, string>>({}); // respaldo si el navegador no deja usar localStorage
  const counter = useRef(0);

  // Al abrir la app se envía por correo el resumen de estudiantes en riesgo.
  // El servidor evita repetirlo en cada recarga (ver notifyCoordinatorOfNewAlerts).
  useEffect(() => {
    notifyCoordinatorOfNewAlerts().catch(() => {});
  }, []);

  // Detecta a los estudiantes nuevos en riesgo cada vez que se abre o recarga la página
  // (o cuando cambia la lista, p. ej. después de registrar una atención).
  useEffect(() => {
    if (!userKey) return;
    let seen: Record<string, string> = memorySeen.current;
    try {
      const raw = localStorage.getItem(seenKey(userKey));
      if (raw) seen = JSON.parse(raw) as Record<string, string>;
    } catch { /* se usa la memoria de esta sesión */ }

    const nuevos = students
      .filter((s) => {
        const prev = seen[s.rut];
        return !prev || (prev === "amarillo" && s.nivel === "rojo");
      })
      .map((s) => ({ s, escalated: seen[s.rut] === "amarillo" && s.nivel === "rojo" }))
      .sort((a, b) => (a.s.nivel === b.s.nivel ? a.s.nombre.localeCompare(b.s.nombre, "es") : a.s.nivel === "rojo" ? -1 : 1));

    // Se registra de inmediato lo que ya se vio (y se descarta a quien salió del riesgo).
    const actual: Record<string, string> = Object.fromEntries(students.map((s) => [s.rut, s.nivel]));
    memorySeen.current = actual;
    try { localStorage.setItem(seenKey(userKey), JSON.stringify(actual)); } catch { /* idem */ }

    if (nuevos.length === 0) return;
    const lote = ++counter.current;
    const individuales = nuevos.length > MAX_INDIVIDUALES + 1 ? nuevos.slice(0, MAX_INDIVIDUALES) : nuevos;
    const resto = nuevos.slice(individuales.length);
    const nuevosItems: Item[] = individuales.map((n, i) => ({
      id: `${lote}:${n.s.rut}`, kind: "student", student: n.s, escalated: n.escalated, delay: i * STAGGER_MS,
    }));
    if (resto.length > 0) {
      nuevosItems.push({
        id: `${lote}:resumen`, kind: "summary", total: resto.length,
        altos: resto.filter((r) => r.s.nivel === "rojo").length, delay: individuales.length * STAGGER_MS,
      });
    }
    setItems((prev) => [...prev, ...nuevosItems]);
  }, [students, userKey]);

  // Salida suave: primero se marca como "leaving" (se desvanece y se pliega) y luego se quita del todo.
  const dismiss = useCallback((id: string) => {
    if (leavingRef.current.has(id)) return;
    leavingRef.current.add(id);
    setLeaving((l) => [...l, id]);
    window.setTimeout(() => {
      leavingRef.current.delete(id);
      setLeaving((l) => l.filter((x) => x !== id));
      setItems((prev) => prev.filter((it) => it.id !== id));
    }, EXIT_MS);
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="risk-toast-stack" aria-live="polite" aria-label="Alertas de riesgo">
      {items.map((it) => (
        <div key={it.id} className={`risk-toast-wrap ${leaving.includes(it.id) ? "leaving" : ""}`}>
          <Toast item={it} onDismiss={dismiss} />
        </div>
      ))}
    </div>
  );
}
