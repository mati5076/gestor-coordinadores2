"use client";
import { Suspense, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import TopNav from "@/components/TopNav";
import Sidebar from "@/components/Sidebar";
import RiskAlertToasts from "@/components/RiskAlertToasts";
import AuditAlertToasts, { type AuditAlert } from "@/components/AuditAlertToasts";
import GuidedTour from "@/components/GuidedTour";
import { DialogProvider } from "@/components/Dialog";
import type { RiskyStudent } from "@/lib/risk-alerts";

export type SessionUser = {
  nombre: string; email: string; isAdmin?: boolean; isSuperAdmin?: boolean;
  /** Rol que se muestra junto al nombre: «coordinador», «administrador» o «super administrador». */
  rol?: string;
  /** Permisos que el administrador le dio al coordinador (el administrador siempre tiene todos). */
  permisos?: { eliminar: boolean; importar: boolean; exportar: boolean };
};

const AUTH_ROUTES = ["/login", "/cambiar-password"];

export default function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
}) {
  const pathname = usePathname();
  // Avisos emergentes: se piden aparte para no retrasar la página. `null` = todavía no llegan (o falló la consulta).
  const [avisos, setAvisos] = useState<{ riskyStudents: RiskyStudent[]; auditAlerts: AuditAlert[] } | null>(null);
  const email = user?.email;
  useEffect(() => {
    if (!email || AUTH_ROUTES.includes(pathname)) { setAvisos(null); return; }
    let vigente = true;
    fetch("/api/avisos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vigente && d) setAvisos(d); })
      .catch(() => {});
    return () => { vigente = false; };
  }, [email, pathname]);
  if (AUTH_ROUTES.includes(pathname)) {
    // Las pantallas de login y cambio de contraseña no llevan menús.
    return <DialogProvider>{children}</DialogProvider>;
  }

  return (
    <DialogProvider>
    <div id="shell">
      {/* Nivel 1: módulos */}
      <TopNav user={user} />

      <div className="shell-body">
        {/* Nivel 2: opciones del módulo (useSearchParams exige Suspense) */}
        <Suspense fallback={<aside className="sidebar" aria-hidden="true" />}>
          <Sidebar user={user} />
        </Suspense>
        {/* Contenido */}
        <div className="main">{children}</div>
      </div>

      {/* Se montan solo con datos reales: una lista vacía provisional borraría el registro de avisos ya vistos. */}
      {avisos && <RiskAlertToasts students={avisos.riskyStudents} userKey={user?.email ?? ""} />}
      {avisos && user?.isAdmin && <AuditAlertToasts alerts={avisos.auditAlerts} userKey={user.email} />}
      <GuidedTour user={user} />
    </div>
    </DialogProvider>
  );
}
