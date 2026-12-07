import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSuperAdminSession } from "@/lib/session";
import { ADMIN_EMAILS, isSuperAdminEmail } from "@/lib/auth";
import { Topbar } from "@/components/ui";
import SuperAdminPanel, { type CuentaRol } from "@/components/SuperAdminPanel";

export const dynamic = "force-dynamic";

/** Administración → Administradores: solo el super administrador. Aquí decide quién puede ser administrador. */
export default async function SuperAdminPage() {
  if (!(await getSuperAdminSession())) redirect("/");

  const users = await prisma.user.findMany({ orderBy: [{ nombre: "asc" }], select: { id: true, nombre: true, email: true, habilitado: true, esAdmin: true, createdAt: true } });
  const cuentas: CuentaRol[] = users.map((u) => {
    const email = u.email.toLowerCase();
    const rol: CuentaRol["rol"] = isSuperAdminEmail(email) ? "super" : ADMIN_EMAILS.includes(email) ? "fijo" : u.esAdmin ? "admin" : "coordinador";
    return { id: u.id, nombre: u.nombre, email: u.email, habilitado: u.habilitado, rol, createdAt: u.createdAt.toISOString().slice(0, 10) };
  });
  return (
    <>
      <Topbar title="Administradores" subtitle="Solo tú, como super administrador, decides qué cuentas son administradoras. Los administradores no pueden darse ni quitarse este rol." />
      <div className="content content-wide">
        <SuperAdminPanel cuentas={cuentas} />
      </div>
    </>
  );
}
