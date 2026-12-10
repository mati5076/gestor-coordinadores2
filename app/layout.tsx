import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { getSession } from "@/lib/session";
import { getHighRiskStudents } from "@/lib/risk-alerts";
import { getScopeForUser } from "@/lib/scope";
import { getUltimasModificacionesDeCoordinadores } from "@/lib/auditoria";

export const metadata: Metadata = {
  title: "Seguimiento — Gestión de Atención Estudiantil",
  description: "Registro, alertas y KPIs de atención estudiantil",
};

// Necesario para que el celular use su ancho real y no una vista de escritorio reducida.
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2B2B2B" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  // Solo consultamos la base de datos si hay sesión (en /login y /cambiar-password no aplica).
  const scope = session ? await getScopeForUser({ id: session.sub, email: session.email, nombre: session.nombre }) : null;
  const user = session && scope
    ? {
        nombre: session.nombre, email: session.email, isAdmin: scope.isAdmin, isSuperAdmin: scope.isSuperAdmin,
        rol: scope.isSuperAdmin ? "super administrador" : scope.isAdmin ? "administrador" : "coordinador",
        permisos: { eliminar: scope.permisos.eliminar, importar: scope.permisos.importar, exportar: scope.permisos.exportar },
      }
    : null;
  // Los coordinadores reciben avisos de alumnos en riesgo; las alertas del administrador son una bitácora de auditoría
  // de lo que modifican los coordinadores (ver lib/auditoria.ts), así que a él no se le avisa del riesgo.
  const riskyStudents = scope && !scope.isAdmin ? await getHighRiskStudents(scope) : [];
  const auditAlerts = scope?.isAdmin ? await getUltimasModificacionesDeCoordinadores(20) : [];

  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes de pintar para que no parpadee */}
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t==='dark')document.documentElement.dataset.theme='dark'}catch(e){}" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Lexend:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AppShell user={user} riskyStudents={riskyStudents} auditAlerts={auditAlerts}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
