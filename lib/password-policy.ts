// Política de contraseñas (se usa en el servidor y en los formularios, por eso no importa nada).
// Toda contraseña nueva —al cambiarla en el perfil o al restablecerla desde el enlace— debe mezclar:
// mayúsculas, minúsculas, números y símbolos especiales (@ # $ % ! _ …), con un largo mínimo.

export const MIN_PASSWORD_LENGTH = 8;

export type PasswordCheck = { id: string; label: string; ok: boolean };

/** Cada requisito con su estado, para mostrar la lista en vivo mientras se escribe. */
export function passwordChecks(p: string): PasswordCheck[] {
  return [
    { id: "len", label: `Al menos ${MIN_PASSWORD_LENGTH} caracteres`, ok: p.length >= MIN_PASSWORD_LENGTH },
    { id: "upper", label: "Una letra mayúscula (A-Z)", ok: /\p{Lu}/u.test(p) },
    { id: "lower", label: "Una letra minúscula (a-z)", ok: /\p{Ll}/u.test(p) },
    { id: "digit", label: "Un número (0-9)", ok: /[0-9]/.test(p) },
    { id: "symbol", label: "Un símbolo especial (@ # $ % ! _ …)", ok: /[^\p{L}\p{N}\s]|_/u.test(p) },
  ];
}

/** null si la contraseña cumple todo; si no, un mensaje con lo que falta. */
export function validatePassword(p: string): string | null {
  const falta = passwordChecks(p).filter((c) => !c.ok);
  if (falta.length === 0) return null;
  return `La contraseña no es segura. Falta: ${falta.map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1)).join("; ")}.`;
}
