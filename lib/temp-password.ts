import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "crypto";

// Contraseñas temporales de las cuentas nuevas.
// - Se generan aleatorias (crypto.randomInt) sin caracteres ambiguos (0/O, 1/l/I).
// - Se guardan CIFRADAS con AES-256-GCM (la clave sale de AUTH_SECRET), nunca en claro en la base de datos.
// - Solo el administrador puede descifrarlas (acción de servidor con revalidación de sesión) y cada consulta queda en la bitácora.
// - La contraseña con la que realmente se inicia sesión se guarda como hash bcrypt, igual que siempre.

const UP = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOW = "abcdefghijkmnpqrstuvwxyz";
const NUM = "23456789";
const SYM = "@#$%!_&*+?";
const ALL = UP + LOW + NUM;

export const TEMP_PASSWORD_LENGTH = 12;

const pick = (set: string) => set[randomInt(set.length)];

/** Contraseña temporal de 12 caracteres con mayúscula, minúscula, número y símbolo. */
export function generateTempPassword(): string {
  const chars = [pick(UP), pick(LOW), pick(NUM), pick(SYM)];
  while (chars.length < TEMP_PASSWORD_LENGTH) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function key(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Falta la variable de entorno AUTH_SECRET.");
  return createHash("sha256").update(`temp-password:${secret}`).digest();
}

/** Cifra la contraseña temporal. Formato: v1.<iv>.<tag>.<texto cifrado> (base64url). */
export function encryptTempPassword(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** Descifra el valor guardado. Devuelve null si el formato no es válido o si la clave cambió. */
export function decryptTempPassword(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    const [v, iv, tag, ct] = stored.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
