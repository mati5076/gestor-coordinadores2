import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/auth";
import { Topbar } from "@/components/ui";
import AdminUsers from "@/components/AdminUsers";
import { parseOcultos } from "@/lib/permisos";

export const dynamic = "force-dynamic";

export default async function AdminUsuariosPage({ searchParams }: { searchParams: { vista?: string } }) {
  if (!(await getAdminSession())) redirect("/");

  const [users, carreras, studentCounts] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" }, include: { carreras: { select: { id: true } } } }),
    prisma.carrera.findMany({ orderBy: { nombre: "asc" } }),
    prisma.student.groupBy({ by: ["carrera"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);
  const nPorCarrera = new Map(studentCounts.map((g) => [g.carrera, g._count._all]));
  return (
    <>
      <Topbar title="Administración" subtitle="Configura las carreras, asigna a cada coordinador las que puede atender y administra sus cuentas." />
      <div className="content content-wide">
        <AdminUsers
          users={users.map((u) => ({
            id: u.id,
            nombre: u.nombre,
            email: u.email,
            createdAt: u.createdAt.toISOString().slice(0, 10),
            isAdmin: isAdminEmail(u.email),
            habilitado: u.habilitado,
            tempPendiente: Boolean(u.tempPassword),
            tempPasswordAt: u.tempPasswordAt ? u.tempPasswordAt.toISOString().slice(0, 10) : null,
            carreraIds: u.carreras.map((c) => c.id),
            permEliminar: u.permEliminar,
            permImportar: u.permImportar,
            permExportar: u.permExportar,
            panelOcultos: parseOcultos(u.panelOcultos),
          }))}
          carreras={carreras.map((c) => ({ id: c.id, nombre: c.nombre, area: c.area ?? null, estudiantes: nPorCarrera.get(c.nombre) ?? 0 }))}
          seccion={searchParams.vista}
        />
      </div>
    </>
  );
}
