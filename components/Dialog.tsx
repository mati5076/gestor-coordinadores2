"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/**
 * Cuadros de diálogo con el estilo de la página (reemplazan a confirm() y alert() del navegador,
 * que muestran "…vercel.app dice" con colores del sistema).
 *
 *   const dialog = useDialog();
 *   if (!(await dialog.confirm({ title: "¿Eliminar…?", message: "…", confirmText: "Eliminar", tone: "danger" }))) return;
 *   await dialog.alert({ title: "Atención registrada", tone: "success", highlight: "12 min 40 s", highlightLabel: "Duración" });
 */

export type DialogTone = "danger" | "success" | "info" | "warn";

export type DialogOptions = {
  title: string;
  message?: React.ReactNode;
  tone?: DialogTone;
  confirmText?: string;
  cancelText?: string;
  /** Dato destacado en grande (p. ej. la duración de una atención). */
  highlight?: string;
  highlightLabel?: string;
};

type Pending = DialogOptions & { id: number; kind: "confirm" | "alert"; resolve: (v: boolean) => void };

type DialogApi = {
  confirm: (o: DialogOptions) => Promise<boolean>;
  alert: (o: DialogOptions | string) => Promise<void>;
};

const Ctx = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useDialog debe usarse dentro de <DialogProvider>.");
  return api;
}

const ICONS: Record<DialogTone, React.ReactNode> = {
  danger: <><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></>,
  success: <><circle cx="12" cy="12" r="10" /><polyline points="8 12.5 11 15.5 16 9.5" /></>,
  info: <><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></>,
  warn: <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></>,
};

function DialogView({ d, onClose }: { d: Pending; onClose: (ok: boolean) => void }) {
  const tone: DialogTone = d.tone ?? (d.kind === "confirm" ? "warn" : "info");
  const primaryRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);

  const close = useCallback((ok: boolean) => {
    setLeaving(true);
    window.setTimeout(() => onClose(ok), 140);
  }, [onClose]);

  useEffect(() => {
    // En acciones destructivas el foco parte en "Cancelar" para que un Enter accidental no borre nada.
    (d.tone === "danger" && d.kind === "confirm" ? cancelRef : primaryRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [d, close]);

  const confirmText = d.confirmText ?? (d.kind === "confirm" ? "Aceptar" : "Entendido");
  return (
    <div className={`dlg-overlay ${leaving ? "leaving" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
      <div className={`dlg-box dlg-${tone}`} role={d.kind === "confirm" ? "alertdialog" : "dialog"} aria-modal="true" aria-labelledby="dlg-title">
        <div className="dlg-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[tone]}</svg>
        </div>
        <h2 id="dlg-title" className="dlg-title">{d.title}</h2>
        {d.highlight && (
          <div className="dlg-highlight">
            {d.highlightLabel && <span>{d.highlightLabel}</span>}
            <b>{d.highlight}</b>
          </div>
        )}
        {d.message && <div className="dlg-message">{d.message}</div>}
        <div className="dlg-actions">
          {d.kind === "confirm" && (
            <button ref={cancelRef} type="button" className="btn" onClick={() => close(false)}>{d.cancelText ?? "Cancelar"}</button>
          )}
          <button ref={primaryRef} type="button" className={`btn ${tone === "danger" ? "btn-danger-solid-red" : "btn-primary"}`} onClick={() => close(true)}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  // Cola: si se piden varios cuadros seguidos, se muestran uno tras otro.
  const [queue, setQueue] = useState<Pending[]>([]);
  const queueRef = useRef<Pending[]>([]);
  queueRef.current = queue;
  const nextId = useRef(1);

  const confirm = useCallback((o: DialogOptions) => new Promise<boolean>((resolve) => {
    setQueue((q) => [...q, { ...o, id: nextId.current++, kind: "confirm", resolve }]);
  }), []);

  const alert = useCallback((o: DialogOptions | string) => new Promise<void>((resolve) => {
    const opts: DialogOptions = typeof o === "string" ? { title: o } : o;
    setQueue((q) => [...q, { ...opts, id: nextId.current++, kind: "alert", resolve: () => resolve() }]);
  }), []);

  const current = queue[0];
  const handleClose = useCallback((ok: boolean) => {
    const head = queueRef.current[0];
    if (!head) return;
    head.resolve(ok);
    setQueue((q) => q.filter((x) => x.id !== head.id));
  }, []);

  return (
    <Ctx.Provider value={{ confirm, alert }}>
      {children}
      {current && <DialogView key={current.id} d={current} onClose={handleClose} />}
    </Ctx.Provider>
  );
}
