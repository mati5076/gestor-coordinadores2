// Toda fecha que muestra la página va en formato día/mes/año (dd/mm/aaaa).

/** "2026-11-28" (o un ISO completo) → "28/11/2026". Toda fecha que muestra la página usa este formato día/mes/año. */
export function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}

/** Instante (Date o ISO) → "28/11/2026 14:35", en hora de Chile. Se usa en la bitácora. */
export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  const parts = new Intl.DateTimeFormat("es-CL", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago",
  }).formatToParts(typeof d === "string" ? new Date(d) : d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}/${p("month")}/${p("year")} ${p("hour") === "24" ? "00" : p("hour")}:${p("minute")}`;
}

/** Inicio (00:00, hora de Chile) del día "YYYY-MM-DD", como instante UTC. Sirve para filtrar por rango de fechas. */
export function startOfDayChile(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Desfase de Chile ese día (-3 o -4 según horario de verano), medido al mediodía para evitar el cambio de hora de medianoche.
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", timeZoneName: "shortOffset" })
    .formatToParts(new Date(utc + 12 * 3600_000)).find((p) => p.type === "timeZoneName")?.value ?? "GMT-3";
  const off = /GMT([+-]\d+)/.exec(name);
  return new Date(utc - (off ? Number(off[1]) : -3) * 3600_000);
}

/** Inicio del día siguiente (hora de Chile) al día "YYYY-MM-DD". */
export function startOfNextDayChile(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return startOfDayChile(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1)).toISOString().slice(0, 10));
}

/** Día (YYYY-MM-DD) en hora de Chile de un instante. */
export function dayKeyChile(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}`;
}
