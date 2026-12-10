/**
 * Validaciones de texto compartidas entre el navegador (para avisar mientras se escribe) y el servidor
 * (que es quien realmente las hace cumplir). Sin dependencias: se puede importar desde ambos lados.
 */

/** Letras de cualquier idioma (con tildes, ñ, ü…) y sus marcas combinadas. */
const LETRA = /\p{L}/u;
/** Todo lo que NO es letra ni espacio. */
const NO_LETRA_NI_ESPACIO = /[^\p{L}\p{M} ]+/gu;

export const MOTIVO_MIN = 5;
export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 80;

/**
 * Motivo de eliminación de un estudiante: mínimo 5 caracteres y debe llevar al menos una letra.
 * Así no se acepta un motivo hecho solo de números («12345») o de símbolos («!!!!!»); sí se aceptan textos alfanuméricos («Duplicado ficha 2»).
 * Devuelve el mensaje de error, o null si el motivo es válido.
 */
export function errorMotivo(texto: string): string | null {
  const t = (texto ?? "").replace(/\s+/g, " ").trim();
  if (t.length < MOTIVO_MIN) return `Obligatorio: escribe al menos ${MOTIVO_MIN} caracteres para poder continuar.`;
  if (!LETRA.test(t)) return "El motivo no puede ser solo números o símbolos: debe incluir letras (puede combinarlas con números).";
  return null;
}

/** Quita de un nombre todo lo que no sea una letra o un espacio (@ " ! | ° ¡ ? ¿ / números, etc.). Sirve para limpiar mientras se escribe. */
export function limpiarNombre(texto: string): string {
  return (texto ?? "").replace(NO_LETRA_NI_ESPACIO, "").replace(/ {2,}/g, " ");
}

/** Normaliza un nombre ya validado: sin espacios repetidos ni en los bordes. */
export function normalizarNombre(texto: string): string {
  return (texto ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Nombre de una persona (p. ej. un coordinador nuevo): solo letras (con tildes y ñ) y espacios, entre 2 y 80 caracteres.
 * Devuelve el mensaje de error, o null si es válido.
 */
export function errorNombrePersona(texto: string): string | null {
  const t = normalizarNombre(texto);
  if (t.length < NOMBRE_MIN) return "Escribe el nombre completo.";
  if (t.length > NOMBRE_MAX) return `El nombre no puede superar los ${NOMBRE_MAX} caracteres.`;
  if (limpiarNombre(t) !== t) return "El nombre solo puede tener letras y espacios: no uses números ni caracteres especiales como @ \" ! | ° ¡ ? ¿ /";
  return null;
}
