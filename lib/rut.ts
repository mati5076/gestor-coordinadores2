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

// ============================================================================
// LISTA NEGRA: RUT con dígito verificador correcto pero que no se pueden asignar
// a una persona real (repetidos, secuencias, de prueba). Se guardan normalizados.
// Para bloquear otro, agrégalo aquí ("cuerpo-DV", sin puntos).
// ============================================================================
export const RUT_LISTA_NEGRA: readonly string[] = [
  // Dígito repetido
  "1111111-4", "2222222-8", "3333333-1", "4444444-5", "5555555-9", "6666666-2", "7777777-6", "8888888-K", "9999999-3",
  "11111111-1", "22222222-2", "33333333-3", "44444444-4", "55555555-5", "66666666-6", "77777777-7", "88888888-8", "99999999-9",
  // Secuencias ascendentes / descendentes
  "1234567-4", "2345678-8", "3456789-1", "23456789-6",
  "9876543-3", "8765432-K", "7654321-6", "6543210-2", "98765432-5", "87654321-4", "76543210-3",
];

const LISTA_NEGRA = new Set(RUT_LISTA_NEGRA);

/** ¿Este RUT (en cualquier formato: "11.111.111-1", "111111111") está en la lista negra? */
export function esRutListaNegra(input: string | null | undefined): boolean {
  const n = normalizeRut(input);
  return n !== null && LISTA_NEGRA.has(n);
}

/** Mensaje estándar cuando se rechaza un RUT de la lista negra. */
export const MSG_RUT_LISTA_NEGRA = "Ese RUT no es asignable (es un RUT de prueba o con dígitos repetidos/secuenciales). Ingresa el RUT real del estudiante.";
