import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/auth";
import { Topbar } from "@/components/ui";
import ProfileForm from "@/components/ProfileForm";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await prisma.user.findUnique({ where: { id: session.sub }, select: { nombre: true, email: true, tempPassword: true } });
  if (!user) redirect("/login");

  return (
    <>
      <Topbar title="Mi perfil" subtitle="Tu nombre, tu correo y tu contraseña." />
      <div className="content">
        <ProfileForm nombre={user.nombre} email={user.email} rol={isAdminEmail(user.email) ? "Administrador" : "Coordinador"} temporal={Boolean(user.tempPassword)} />
      </div>
    </>
  );
}
