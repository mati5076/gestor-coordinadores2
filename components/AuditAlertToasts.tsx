"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";

/**
 * Avisos emergentes del ADMINISTRADOR. Sus alertas funcionan como una bitácora de auditoría: en vez de avisar de alumnos
 * en riesgo, avisan de las modificaciones que hicieron los coordinadores (atenciones, estudiantes, importaciones…).
 * Solo salen las que ocurrieron desde la última vez que este navegador las vio; el detalle completo está en Alertas.
 */
export type AuditAlert = {
  id: string;
  tipo: string;
  accion: string;
  titulo: string;
  actorNombre: string;
  createdAt: string; // ISO
};

const VISIBLE_MS = 6_000;
const STAGGER_MS = 120;
const EXIT_MS = 420;
const MAX_INDIVIDUALES = 3;
const seenKey = (userKey: string) => `audit-alerts-seen:${userKey}`;

type Item =
  | { id: string; kind: "entry"; alert: AuditAlert; delay: number }
  | { id: string; kind: "summary"; total: number; delay: number };

function Toast({ item, onDismiss }: { item: Item; onDismiss: (id: string) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDismiss(item.id), item.delay + VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [item.id, item.delay, onDismiss]);
  const style = { "--d": `${item.delay}ms`, "--life": `${VISIBLE_MS}ms` } as React.CSSProperties;

  if (item.kind === "summary") {
    return (
      <div className="risk-toast lvl-resumen" role="alert" style={style}>
        <span className="risk-toast-icon"><Icon name="history" size={18} /></span>
        <div className="risk-toast-body">
          <span className="risk-toast-kicker">Bitácora</span>
          <b className="risk-toast-name">y {item.total} modificación{item.total === 1 ? "" : "es"} más de coordinadores</b>
          <Link href="/alertas" className="risk-toast-link" onClick={() => onDismiss(item.id)}>Ver la bitácora →</Link>
        </div>
        <button type="button" className="risk-toast-close" aria-label="Cerrar alerta" onClick={() => onDismiss(item.id)}>×</button>
        <span className="risk-toast-bar" />
      </div>
    );
  }
  const a = item.alert;
  return (
    <div className="risk-toast lvl-resumen" role="alert" style={style}>
      <span className="risk-toast-icon"><Icon name="history" size={18} /></span>
      <div className="risk-toast-body">
        <span className="risk-toast-kicker">{a.actorNombre} {a.accion}</span>
        <b className="risk-toast-name">{a.titulo}</b>
        <Link href="/alertas" className="risk-toast-link" onClick={() => onDismiss(item.id)}>Ver en la bitácora →</Link>
      </div>
      <button type="button" className="risk-toast-close" aria-label="Cerrar alerta" onClick={() => onDismiss(item.id)}>×</button>
      <span className="risk-toast-bar" />
    </div>
  );
}

export default function AuditAlertToasts({ alerts, userKey }: { alerts: AuditAlert[]; userKey: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [leaving, setLeaving] = useState<string[]>([]);
  const leavingRef = useRef<Set<string>>(new Set());
  const memorySeen = useRef<string>("");
  const counter = useRef(0);

  useEffect(() => {
    if (!userKey || alerts.length === 0) return;
    const newest = alerts.reduce((m, a) => (a.createdAt > m ? a.createdAt : m), "");
    let seen = memorySeen.current;
    try { seen = localStorage.getItem(seenKey(userKey)) ?? seen; } catch { /* se usa la memoria de esta sesión */ }
    memorySeen.current = newest;
    try { localStorage.setItem(seenKey(userKey), newest); } catch { /* idem */ }
    // Primera vez en este navegador: se toma como punto de partida, sin inundar con avisos antiguos.
    if (!seen) return;

    const nuevos = alerts.filter((a) => a.createdAt > seen).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (nuevos.length === 0) return;
    const lote = ++counter.current;
    const individuales = nuevos.length > MAX_INDIVIDUALES + 1 ? nuevos.slice(0, MAX_INDIVIDUALES) : nuevos;
    const resto = nuevos.length - individuales.length;
    const nuevosItems: Item[] = individuales.map((a, i) => ({ id: `${lote}:${a.id}`, kind: "entry", alert: a, delay: i * STAGGER_MS }));
    if (resto > 0) nuevosItems.push({ id: `${lote}:resumen`, kind: "summary", total: resto, delay: individuales.length * STAGGER_MS });
    setItems((prev) => [...prev, ...nuevosItems]);
  }, [alerts, userKey]);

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
    <div className="risk-toast-stack" aria-live="polite" aria-label="Modificaciones de coordinadores">
      {items.map((it) => (
        <div key={it.id} className={`risk-toast-wrap ${leaving.includes(it.id) ? "leaving" : ""}`}>
          <Toast item={it} onDismiss={dismiss} />
        </div>
      ))}
    </div>
  );
}
