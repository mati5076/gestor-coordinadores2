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

/** Segundos exactos → texto: 95 → "1 min 35 s", 3905 → "1 h 05 min 05 s", null → "—". Se usa para el tiempo congelado al cerrar un caso. */
export function fmtSegundos(seg: number | null | undefined): string {
  if (seg === null || seg === undefined) return "—";
  const total = Math.max(0, Math.round(seg));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d} d ${dos(h)} h ${dos(m)} min ${dos(s)} s`;
  if (h > 0) return `${h} h ${dos(m)} min ${dos(s)} s`;
  if (m > 0) return `${m} min ${dos(s)} s`;
  return `${s} s`;
}

// ── Duración de la atención como tipo TIME de la base de datos (Atencion.duracion, HH:MM:SS) ──
// Prisma entrega/recibe una columna `time` como un Date en 1970-01-01 (UTC); solo importa la hora del día.
// Una atención no puede pasar de 23:59:59 (límite del tipo time).

const MAX_SEG = 86_399;

/** Segundos → Date que Prisma guarda en la columna `time` (3905 → 01:05:05). */
export function segToTime(seg: number): Date {
  const s = Math.min(MAX_SEG, Math.max(0, Math.round(Number.isFinite(seg) ? seg : 0)));
  return new Date(Date.UTC(1970, 0, 1, 0, 0, s));
}

/** Date de una columna `time` → segundos desde las 00:00:00. */
export function timeToSeg(d: Date | null | undefined): number {
  if (!d) return 0;
  return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
}

/** Segundos → "HH:MM:SS" (lo que usa <input type="time" step="1"> y la bitácora). */
export function segToHHMMSS(seg: number): string {
  const s = Math.min(MAX_SEG, Math.max(0, Math.round(seg || 0)));
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(Math.floor(s / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
}

/** "HH:MM" o "HH:MM:SS" → segundos; null si el texto no es una hora válida. */
export function hhmmssToSeg(v: FormDataEntryValue | string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]), s = Number(m[3] ?? 0);
  if (h > 23 || mi > 59 || s > 59) return null;
  return h * 3600 + mi * 60 + s;
}

/** Minutos con un decimal ("12,5 min") para promedios: no se pierden los segundos al redondear. */
export function fmtMin(min: number): string {
  const r = Math.round(min * 10) / 10;
  return `${Number.isInteger(r) ? r : r.toFixed(1).replace(".", ",")} min`;
}
