import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { getSession } from "@/lib/session";
import { getScopeForUser } from "@/lib/scope";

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
  // Los avisos (riesgo / auditoría) ya no se calculan aquí: los pide el navegador a /api/avisos después de pintar la página.

  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes de pintar para que no parpadee */}
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t==='dark')document.documentElement.dataset.theme='dark'}catch(e){}" }} />
        {/* Fuentes sin bloquear el primer pintado: la hoja se pide como "print" y se activa al cargar (con fuente de respaldo mientras tanto). */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          id="gfonts"
          href="https://fonts.googleapis.com/css2?family=Lexend:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
          media="print"
        />
        <script dangerouslySetInnerHTML={{ __html: "(function(){var l=document.getElementById('gfonts');if(!l)return;function on(){l.media='all'}if(l.sheet)on();else l.addEventListener('load',on)})()" }} />
        <noscript>
          <link href="https://fonts.googleapis.com/css2?family=Lexend:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        </noscript>
      </head>
      <body>
        <AppShell user={user}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
