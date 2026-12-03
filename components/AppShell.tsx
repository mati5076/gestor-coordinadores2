"use client";
import { Suspense, useEffect, useState } from "react";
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
  const [navOpen, setNavOpen] = useState(false);

  // En el celular el menú lateral es un panel deslizable: se cierra al cambiar de página.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  // El tour guiado abre/cierra el menú lateral en el celular para poder señalarlo.
  useEffect(() => {
    const onNav = (e: Event) => setNavOpen(!!(e as CustomEvent<{ open: boolean }>).detail?.open);
    window.addEventListener("tour:nav", onNav);
    return () => window.removeEventListener("tour:nav", onNav);
  }, []);

  if (AUTH_ROUTES.includes(pathname)) {
    // Las pantallas de login y cambio de contraseña no llevan menús.
    return <DialogProvider>{children}</DialogProvider>;
  }

  return (
    <DialogProvider>
    <div id="shell" className={navOpen ? "nav-open" : ""}>
      {/* Nivel 1: módulos */}
      <TopNav user={user} navOpen={navOpen} onToggleMenu={() => setNavOpen((o) => !o)} />

      <div className="shell-body">
        {/* Nivel 2: opciones del módulo (useSearchParams exige Suspense) */}
        <Suspense fallback={<aside className="sidebar" aria-hidden="true" />}>
          <Sidebar user={user} onNavigate={() => setNavOpen(false)} />
        </Suspense>
        <div className="scrim" onClick={() => setNavOpen(false)} />
        {/* Contenido */}
        <div className="main">{children}</div>
      </div>

      <RiskAlertToasts students={riskyStudents} userKey={user?.email ?? ""} />
      <GuidedTour user={user} />
    </div>
    </DialogProvider>
  );
}
