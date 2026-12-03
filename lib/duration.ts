// Duración de una atención. El cronómetro es invisible: arranca al abrir "Nueva atención"
// y se detiene al presionar "Registrar atención" (ver components/AtencionFormModal.tsx).

/** Minutos redondeados al más cercano; mínimo 1 si hubo algo de tiempo. Es lo que se guarda en Atencion.duracionMin. */
export function msToMinutes(ms: number): number {
  return ms <= 0 ? 0 : Math.max(1, Math.round(ms / 60000));
}

/** "2 min 35 s", "1 h 05 min", "45 s". Se muestra en el aviso al guardar. */
export function fmtDuracion(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, "0")} s`;
  return `${s} s`;
}
