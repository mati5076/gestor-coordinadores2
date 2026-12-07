// Crea (o actualiza) una cuenta administradora SIN tocar ningún otro dato.
// Es seguro en producción: no borra nada.
//
//   ADMIN_PASSWORD="tu-clave-segura" npm run db:admin
//
// - Por defecto crea admin@inacapmail.cl; usa ADMIN_EMAIL para otro correo.
// - Ya no hay administradores fijos en el código: la cuenta queda con User.esAdmin = true.
// - Si la cuenta no existe, se crea (con ADMIN_PASSWORD, o con una clave aleatoria que se imprime aquí).
// - Si ya existe, solo se cambia su contraseña cuando defines ADMIN_PASSWORD. Siempre queda administradora y habilitada.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { MIN_PASSWORD_LENGTH } from "../lib/auth";

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@inacapmail.cl").trim().toLowerCase();
const prisma = new PrismaClient();

async function main() {
  const given = process.env.ADMIN_PASSWORD;
  if (given && given.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }

  const existing = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
  if (existing && !given) {
    if (!existing.esAdmin || !existing.habilitado) {
      await prisma.user.update({ where: { email: ADMIN_EMAIL }, data: { esAdmin: true, habilitado: true } });
    }
    console.log(`La cuenta ${ADMIN_EMAIL} ya existe y quedó como administradora. Contraseña sin cambios (define ADMIN_PASSWORD para cambiarla).`);
    return;
  }

  const password = given ?? randomBytes(9).toString("base64url");
  const hash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    create: { nombre: "Administrador", email: ADMIN_EMAIL, password: hash, esAdmin: true },
    update: { password: hash, failedAttempts: 0, esAdmin: true, habilitado: true },
  });
  console.log(`Cuenta ${ADMIN_EMAIL} ${existing ? "actualizada" : "creada"} ✔`);
  if (!given) console.log(`Contraseña inicial (cámbiala al entrar): ${password}`);
}

main().finally(() => prisma.$disconnect());