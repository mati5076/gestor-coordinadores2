"use server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/session";
import { isAllowedEmail, isSuperAdminEmail, isAdminUser, canManageAccount } from "@/lib/auth";
import { sendTempPasswordEmail } from "@/lib/password-reset";
import { generateTempPassword, encryptTempPassword, decryptTempPassword } from "@/lib/temp-password";
import { registrarBitacora } from "@/lib/bitacora";
import { PANEL_BLOQUES, PERMISOS, serializeOcultos } from "@/lib/permisos";
import { revalidatePath } from "@/lib/revalidar";
import { randomBytes } from "crypto";
import { errorNombrePersona, normalizarNombre } from "@/lib/validacion";
import bcrypt from "bcryptjs";

export type CrearState = { ok: boolean; message: string; temp?: string } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Genera una contraseña temporal nueva para la cuenta, la guarda (hash bcrypt para iniciar sesión + copia cifrada para que el
 * administrador pueda consultarla) y la envía por correo al coordinador. Si el correo falla, devuelve la contraseña para que
 * el administrador se la entregue.
 */
async function issueTempPassword(user: { id: string; email: string; nombre: string }, nueva: boolean): Promise<{ sent: boolean; temp: string; error?: string }> {
  const temp = generateTempPassword();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: await bcrypt.hash(temp, 10),
      tempPassword: encryptTempPassword(temp),
      tempPasswordAt: new Date(),
      failedAttempts: 0,
      resetTokenHash: null, // cualquier enlace de contraseña anterior queda sin efecto
      resetTokenExp: null,
    },
  });
  const error = await sendTempPasswordEmail({ to: user.email, nombre: user.nombre, password: temp, nueva });
  return { sent: !error, temp, error: error ?? undefined };
}

export async function createCoordinatorAction(_prev: CrearState, formData: FormData): Promise<CrearState> {
  // La autorización se revalida aquí, en el servidor, no solo en el middleware.
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };

  const nombre = normalizarNombre(String(formData.get("nombre") || ""));
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (!nombre || !email) return { ok: false, message: "Completa el nombre y el correo." };
  const errNombre = errorNombrePersona(nombre);
  if (errNombre) return { ok: false, message: errNombre };
  if (!EMAIL_RE.test(email) || !isAllowedEmail(email)) return { ok: false, message: "Solo se permiten correos institucionales @inacapmail.cl." };
  if (isSuperAdminEmail(email)) return { ok: false, message: "Ese correo es el de la cuenta del super administrador." };
  if (await prisma.user.findUnique({ where: { email } })) return { ok: false, message: "Ya existe una cuenta con ese correo." };

  // La cuenta nace con una contraseña temporal aleatoria que se envía a su correo; al entrar por primera vez debe cambiarla.
  // Las cuentas nuevas nacen SIN permisos especiales (no eliminan, importan ni exportan): el administrador se los da en
  // Administración → Permisos de coordinadores. (El valor por defecto `true` de la base solo protege a las cuentas que ya existían.)
  const user = await prisma.user.create({
    data: { nombre, email, password: await bcrypt.hash(randomBytes(24).toString("hex"), 10), permEliminar: false, permImportar: false, permExportar: false },
  });
  const r = await issueTempPassword(user, true);
  await registrarBitacora({
    tipo: "cuenta", accion: "creó", titulo: `Cuenta de coordinador creada: ${nombre} (${email})`,
    detalle: r.sent ? "Se envió su contraseña temporal por correo." : "No se pudo enviar el correo con la contraseña temporal; se entregó al administrador.",
    actor: admin,
  });
  revalidatePath("/admin/usuarios");

  if (r.sent) return { ok: true, message: `Cuenta creada. Enviamos a ${email} su contraseña temporal. La puedes ver en Administración → Cuentas hasta que la cambie.` };
  return {
    ok: true,
    message: `Cuenta creada, pero no se pudo enviar el correo (${r.error}). Entrégale esta contraseña temporal a ${nombre}:`,
    temp: r.temp,
  };
}

/** Genera y envía una contraseña temporal nueva a un coordinador (olvidó la suya, el correo no llegó, etc.). */
export async function resendInviteAction(userId: string): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !canManageAccount(admin.email, user)) return { ok: false, message: "Usuario no encontrado." };
  if (!user.habilitado) return { ok: false, message: "La cuenta está deshabilitada. Habilítala primero para enviarle una contraseña temporal." };

  const r = await issueTempPassword(user, false);
  await registrarBitacora({
    tipo: "cuenta", accion: "generó", titulo: `Contraseña temporal nueva para ${user.nombre} (${user.email})`,
    detalle: r.sent ? "Se envió por correo." : "No se pudo enviar el correo; se entregó al administrador.",
    actor: admin,
  });
  revalidatePath("/admin/usuarios");
  if (r.sent) return { ok: true, message: `Contraseña temporal nueva enviada a ${user.email}.` };
  return { ok: true, message: `No se pudo enviar el correo (${r.error}). Entrégale esta contraseña temporal a ${user.nombre}:`, temp: r.temp };
}

/**
 * Muestra al administrador la contraseña temporal vigente de un coordinador (solo mientras no la haya cambiado).
 * Se descifra en el servidor únicamente a pedido del administrador y cada consulta queda en la bitácora (sin guardar el valor).
 */
export async function revealTempPasswordAction(userId: string): Promise<{ ok: boolean; message?: string; temp?: string }> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { nombre: true, email: true, esAdmin: true, tempPassword: true } });
  if (!user || !canManageAccount(admin.email, user)) return { ok: false, message: "Usuario no encontrado." };
  if (!user.tempPassword) return { ok: false, message: "Esta cuenta ya definió su propia contraseña." };
  const temp = decryptTempPassword(user.tempPassword);
  if (!temp) return { ok: false, message: "No se pudo leer la contraseña temporal. Genera una nueva." };
  await registrarBitacora({
    tipo: "cuenta", accion: "consultó", titulo: `Contraseña temporal consultada: ${user.nombre} (${user.email})`, actor: admin,
  });
  return { ok: true, temp };
}

/** Deshabilita o vuelve a habilitar una cuenta. La cuenta deshabilitada no puede iniciar sesión (ni seguir usando una sesión abierta) ni recibir correos. */
export async function setUserEnabledAction(userId: string, habilitado: boolean): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, message: "Usuario no encontrado." };
  if (user.id === admin.sub || !canManageAccount(admin.email, user)) return { ok: false, message: "Las cuentas administradoras no se pueden deshabilitar desde aquí." };

  await prisma.user.update({
    where: { id: userId },
    // Al deshabilitar también se invalida cualquier enlace de contraseña pendiente.
    data: habilitado ? { habilitado: true } : { habilitado: false, resetTokenHash: null, resetTokenExp: null },
  });
  await registrarBitacora({
    tipo: "cuenta", accion: habilitado ? "habilitó" : "deshabilitó",
    titulo: `Cuenta ${habilitado ? "habilitada" : "deshabilitada"}: ${user.nombre} (${user.email})`,
    actor: admin,
  });
  revalidatePath("/admin/usuarios");
  return {
    ok: true,
    message: habilitado
      ? `${user.email} quedó habilitado: ya puede iniciar sesión.`
      : `${user.email} quedó deshabilitado: no puede iniciar sesión ni recibir correos de la página.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Carreras (catálogo) y asignación de carreras a coordinadores
// ─────────────────────────────────────────────────────────────────────────────

const revalidarCarreras = () => {
  revalidatePath("/admin/usuarios");
  revalidatePath("/estudiantes");
  revalidatePath("/atenciones");
  revalidatePath("/");
  revalidatePath("/alertas");
};

/** Agrega una carrera al catálogo (aparece en la lista desplegable de estudiantes y se puede asignar a coordinadores). */
export async function createCarreraAction(_prev: CrearState, formData: FormData): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const nombre = String(formData.get("nombre") || "").replace(/\s+/g, " ").trim();
  if (!nombre) return { ok: false, message: "Escribe el nombre de la carrera." };
  if (nombre.length > 120) return { ok: false, message: "El nombre es demasiado largo (máx. 120 caracteres)." };

  const existe = (await prisma.carrera.findMany({ select: { nombre: true } })).some((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
  if (existe) return { ok: false, message: `La carrera "${nombre}" ya existe.` };

  await prisma.carrera.create({ data: { nombre } });
  await registrarBitacora({ tipo: "carrera", accion: "creó", titulo: `Carrera agregada al catálogo: ${nombre}`, actor: admin });
  revalidarCarreras();
  return { ok: true, message: `Carrera "${nombre}" agregada.` };
}

/** Asigna (o quita, si viene vacía) el área de una carrera. Alimenta la navegación "por área" de Estudiantes y Atenciones. */
export async function setCarreraAreaAction(carreraId: string, area: string): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const limpia = String(area ?? "").replace(/\s+/g, " ").trim();
  if (limpia.length > 80) return { ok: false, message: "El nombre del área es demasiado largo (máx. 80 caracteres)." };
  const carrera = await prisma.carrera.findUnique({ where: { id: carreraId } });
  if (!carrera) return { ok: false, message: "Carrera no encontrada." };

  // Si ya existe un área escrita igual pero con otras mayúsculas, se reutiliza esa para no duplicar áreas.
  let final: string | null = limpia || null;
  if (final) {
    const otras = await prisma.carrera.findMany({ where: { area: { not: null } }, select: { area: true }, distinct: ["area"] });
    final = otras.find((o) => o.area && o.area.toLowerCase() === final!.toLowerCase())?.area ?? final;
  }
  await prisma.carrera.update({ where: { id: carreraId }, data: { area: final } });
  await registrarBitacora({
    tipo: "carrera", accion: "actualizó",
    titulo: final ? `Área de la carrera ${carrera.nombre}: ${final}` : `Se quitó el área de la carrera ${carrera.nombre}`,
    detalle: carrera.area ? `Antes: ${carrera.area}.` : "Antes: sin área.",
    actor: admin,
  });
  revalidarCarreras();
  return { ok: true, message: final ? `"${carrera.nombre}" ahora pertenece al área "${final}".` : `"${carrera.nombre}" quedó sin área.` };
}

/** Elimina una carrera del catálogo. No se puede si hay estudiantes en ella (se perderían de la vista de los coordinadores). */
export async function deleteCarreraAction(carreraId: string): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const carrera = await prisma.carrera.findUnique({ where: { id: carreraId } });
  if (!carrera) return { ok: false, message: "Carrera no encontrada." };
  const n = await prisma.student.count({ where: { carrera: carrera.nombre } });
  if (n > 0) return { ok: false, message: `No se puede eliminar "${carrera.nombre}": tiene ${n} estudiante${n === 1 ? "" : "s"}. Cámbialos de carrera primero.` };
  await prisma.carrera.delete({ where: { id: carreraId } });
  await registrarBitacora({ tipo: "carrera", accion: "eliminó", titulo: `Carrera eliminada del catálogo: ${carrera.nombre}`, actor: admin });
  revalidarCarreras();
  return { ok: true, message: `Carrera "${carrera.nombre}" eliminada.` };
}

/** Define qué carreras puede atender un coordinador (reemplaza su lista completa). */
export async function setCoordinatorCarrerasAction(userId: string, carreraIds: string[]): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, message: "Usuario no encontrado." };
  if (isAdminUser(user)) return { ok: false, message: "Las cuentas administradoras ya ven todas las carreras." };

  // Solo se aceptan ids que existan en el catálogo.
  const validas = await prisma.carrera.findMany({ where: { id: { in: carreraIds } }, select: { id: true, nombre: true }, orderBy: { nombre: "asc" } });
  await prisma.user.update({ where: { id: userId }, data: { carreras: { set: validas.map((c) => ({ id: c.id })) } } });
  await registrarBitacora({
    tipo: "carrera", accion: "asignó",
    titulo: `Carreras de ${user.nombre} actualizadas`,
    detalle: validas.length ? `Ahora atiende: ${validas.map((c) => c.nombre).join(", ")}.` : "Quedó sin carreras asignadas.",
    actor: admin,
  });
  revalidarCarreras();
  return {
    ok: true,
    message: validas.length
      ? `${user.nombre} ahora atiende: ${validas.map((c) => c.nombre).join(", ")}.`
      : `${user.nombre} quedó sin carreras asignadas: no verá estudiantes hasta que le asignes alguna.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Permisos granulares de coordinadores
// ─────────────────────────────────────────────────────────────────────────────

export type PermisosInput = {
  eliminar: boolean;
  importar: boolean;
  exportar: boolean;
  /** Claves de los bloques del panel general que SÍ puede ver (los demás quedan ocultos). */
  panelVisibles: string[];
};

/** Asigna o revoca los permisos de un coordinador: eliminar/restaurar, importar, exportar y qué bloques del panel general ve. */
export async function setCoordinatorPermisosAction(userId: string, p: PermisosInput): Promise<CrearState> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, message: "No autorizado." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, message: "Usuario no encontrado." };
  if (isAdminUser(user)) return { ok: false, message: "Las cuentas administradoras siempre tienen todos los permisos." };

  const visibles = new Set(p.panelVisibles);
  const ocultos = serializeOcultos(PANEL_BLOQUES.filter((b) => !visibles.has(b.clave)).map((b) => b.clave));
  const antes = { eliminar: user.permEliminar, importar: user.permImportar, exportar: user.permExportar, ocultos: user.panelOcultos };
  await prisma.user.update({
    where: { id: userId },
    data: { permEliminar: !!p.eliminar, permImportar: !!p.importar, permExportar: !!p.exportar, panelOcultos: ocultos },
  });

  const cambios: string[] = [];
  const marca = (v: boolean) => (v ? "sí" : "no");
  for (const perm of PERMISOS) {
    const antesV = perm.clave === "eliminar" ? antes.eliminar : perm.clave === "importar" ? antes.importar : antes.exportar;
    const ahoraV = !!p[perm.clave];
    if (antesV !== ahoraV) cambios.push(`${perm.label}: ${marca(antesV)} → ${marca(ahoraV)}`);
  }
  if (antes.ocultos !== ocultos) {
    const nombre = (c: string) => PANEL_BLOQUES.find((b) => b.clave === c)?.label ?? c;
    const a = new Set(antes.ocultos.split(",").filter(Boolean)), b = new Set(ocultos.split(",").filter(Boolean));
    const ahoraOcultos = [...b].filter((c) => !a.has(c)).map(nombre);
    const ahoraVisibles = [...a].filter((c) => !b.has(c)).map(nombre);
    if (ahoraOcultos.length) cambios.push(`Panel general, se ocultó: ${ahoraOcultos.join(", ")}`);
    if (ahoraVisibles.length) cambios.push(`Panel general, se mostró: ${ahoraVisibles.join(", ")}`);
  }
  if (cambios.length) {
    await registrarBitacora({ tipo: "cuenta", accion: "asignó permisos", titulo: `Permisos de ${user.nombre} (${user.email}) actualizados`, detalle: cambios.join("\n"), actor: admin });
  }
  revalidatePath("/admin/usuarios");
  revalidatePath("/");
  revalidatePath("/estudiantes");
  revalidatePath("/atenciones");
  return { ok: true, message: cambios.length ? `Permisos de ${user.nombre} actualizados. Se aplican de inmediato.` : `${user.nombre} ya tenía esos permisos.` };
}
