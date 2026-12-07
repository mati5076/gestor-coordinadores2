import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { Topbar } from "@/components/ui";
import ProfileForm from "@/components/ProfileForm";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await prisma.user.findUnique({ where: { id: session.sub }, select: { nombre: true, email: true, tempPassword: true } });
  const rol = session.isSuperAdmin ? "Super administrador" : session.isAdmin ? "Administrador" : "Coordinador";
  if (!user) redirect("/login");

  return (
    <>
      <Topbar title="Mi perfil" subtitle="Tu nombre, tu correo y tu contraseña." />
      <div className="content">
        <ProfileForm nombre={user.nombre} email={user.email} rol={rol} temporal={Boolean(user.tempPassword)} />
      </div>
    </>
  );
}
