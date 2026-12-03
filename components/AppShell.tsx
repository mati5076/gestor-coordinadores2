"use client";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import TopNav from "@/components/TopNav";
import Sidebar from "@/components/Sidebar";
import RiskAlertToasts from "@/components/RiskAlertToasts";
import GuidedTour from "@/components/GuidedTour";
import { DialogProvider } from "@/components/Dialog";
import type { RiskyStudent } from "@/lib/risk-alerts";

export type SessionUser = { nombre: string; email: string; isAdmin?: boolean };

const AUTH_ROUTES = ["/login", "/cambiar-password"];

export default function AppShell({
  children,
  user,
  riskyStudents,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
  riskyStudents: RiskyStudent[];
}) {
  const pathname = usePathname();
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

      <RiskAlertToasts students={riskyStudents} userKey={user?.email ?? ""} />
      <GuidedTour user={user} />
    </div>
    </DialogProvider>
  );
}
