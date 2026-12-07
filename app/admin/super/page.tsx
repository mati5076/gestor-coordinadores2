import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSuperAdminSession } from "@/lib/session";
import { isSuperAdminEmail } from "@/lib/auth";
import { Topbar } from "@/components/ui";
import SuperAdminPanel, { type CuentaRol } from "@/components/SuperAdminPanel";

export const dynamic = "force-dynamic";

/** Administración → Administradores: solo el super administrador. Aquí decide quién puede ser administrador. */
export default async function SuperAdminPage() {
  if (!(await getSuperAdminSession())) redirect("/");

  const [users, carreras] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ nombre: "asc" }],
      select: { id: true, nombre: true, email: true, habilitado: true, esAdmin: true, createdAt: true, carreras: { select: { id: true } } },
    }),
    prisma.carrera.count(),
  ]);
  const cuentas: CuentaRol[] = users.map((u) => ({
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    habilitado: u.habilitado,
    rol: isSuperAdminEmail(u.email) ? "super" : u.esAdmin ? "admin" : "coordinador",
    nCarreras: u.carreras.length,
    createdAt: u.createdAt.toISOString().slice(0, 10),
  }));
  return (
    <>
      <Topbar title="Administradores" subtitle="Solo tú, como super administrador, decides qué cuentas son administradoras. Los administradores no pueden darse ni quitarse este rol." />
      <div className="content content-wide">
        <SuperAdminPanel cuentas={cuentas} totalCarreras={carreras} />
      </div>
    </>
  );
}
