"use client";
import { useCallback, useEffect, useState } from "react";
import type { RiskyStudent } from "@/lib/risk-alerts";
import { notifyCoordinatorOfNewAlerts } from "@/app/configuracion/actions";

// Recordamos qué alertas ya cerró el usuario (por pestaña/sesión del
// navegador) para que no vuelvan a aparecer al navegar entre páginas.
const STORAGE_KEY = "risk-alerts-dismissed";

function readDismissed(): string[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

// Cada alerta se cierra sola a los 10 segundos de aparecer.
const AUTO_DISMISS_MS = 10_000;

function Toast({ student, onDismiss }: { student: RiskyStudent; onDismiss: (id: string) => void }) {
  useEffect(() => {
    const t = setTimeout(() => onDismiss(student.rut), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [student.rut, onDismiss]);

  return (
    <div className="risk-toast" role="alert">
      <span className="risk-toast-icon">⚠</span>
      <div className="risk-toast-body">
        <b>Alerta</b>
        <p>
          Alumno con riesgo, favor de poder hacer seguimiento al alumno (<b>{student.nombre}</b>).
        </p>
      </div>
      <button type="button" className="risk-toast-close" aria-label="Cerrar alerta" onClick={() => onDismiss(student.rut)}>
        ×
      </button>
    </div>
  );
}

export default function RiskAlertToasts({ students }: { students: RiskyStudent[] }) {
  const [dismissed, setDismissed] = useState<string[] | null>(null);

  useEffect(() => {
    setDismissed(readDismissed());
  }, []);

  // Al abrir la app se envía por correo el resumen de estudiantes en riesgo a quien entró.
  // El servidor evita repetirlo en cada recarga (máx. 1 por hora, y siempre uno al iniciar sesión).
  useEffect(() => {
    notifyCoordinatorOfNewAlerts().catch(() => {});
  }, []);

  const handleDismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      if (prev?.includes(id)) return prev;
      const next = [...(prev ?? []), id];
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  if (dismissed === null || students.length === 0) return null;
  const visible = students.filter((s) => !dismissed.includes(s.rut));
  if (visible.length === 0) return null;

  return (
    <div className="risk-toast-stack">
      {visible.map((s) => (
        <Toast key={s.rut} student={s} onDismiss={handleDismiss} />
      ))}
    </div>
  );
}
