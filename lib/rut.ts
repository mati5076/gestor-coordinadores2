// ============================================================================
// RUT chileno. En la base de datos se guarda SIEMPRE normalizado: sin puntos,
// con guion y dígito verificador en mayúscula (ej. "12345678-5", "7654321-K").
// Es la clave primaria de Student y la clave foránea de Materia y Atencion.
// ============================================================================

/** Quita todo lo que no sea dígito o K: "12.345.678-5" → "123456785". */
export const compactRut = (v: string | null | undefined) => (v ?? "").replace(/[^0-9kK]/g, "").toUpperCase();

/** Dígito verificador (módulo 11) de la parte numérica del RUT. */
export function dvRut(cuerpo: string): string {
  let suma = 0;
  let mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const r = 11 - (suma % 11);
  return r === 11 ? "0" : r === 10 ? "K" : String(r);
}

/**
 * Convierte lo que escribió la persona ("12.345.678-5", "123456785", "12345678-5")
 * al formato guardado ("12345678-5"). Devuelve `null` si no tiene forma de RUT o
 * si el dígito verificador no corresponde.
 */
export function normalizeRut(input: string | null | undefined): string | null {
  const c = compactRut(input);
  if (c.length < 2) return null;
  const cuerpo = c.slice(0, -1);
  const dv = c.slice(-1);
  if (!/^\d{1,9}$/.test(cuerpo) || Number(cuerpo) < 1) return null;
  if (dvRut(cuerpo) !== dv) return null;
  return `${Number(cuerpo)}-${dv}`;
}

/** Para mostrar: "12345678-5" → "12.345.678-5". Si no es un RUT bien formado, se devuelve tal cual. */
export function formatRut(rut: string | null | undefined): string {
  if (!rut) return "—";
  const m = /^(\d{1,9})-([0-9K])$/.exec(rut);
  if (!m) return rut;
  return `${m[1].replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${m[2]}`;
}

/**
 * ¿El texto buscado coincide con este RUT? Ignora puntos, guion y espacios, así
 * "12.345.678", "12345678-5" o "345678" encuentran a "12345678-5".
 * Solo se aplica si lo escrito parece (parte de) un RUT: dígitos, con K opcional al final.
 */
export function rutMatchesQuery(rut: string, query: string): boolean {
  const q = query.replace(/[.\-\s]/g, "").toUpperCase();
  if (!q || !/^\d+K?$/.test(q)) return false;
  return compactRut(rut).includes(q);
}
