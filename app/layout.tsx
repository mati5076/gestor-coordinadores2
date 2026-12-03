import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { getSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/auth";
import { getHighRiskStudents } from "@/lib/risk-alerts";
import { getScopeForUser } from "@/lib/scope";

export const metadata: Metadata = {
  title: "Seguimiento — Gestión de Atención Estudiantil",
  description: "Registro, alertas y KPIs de atención estudiantil",
};

// Necesario para que el celular use su ancho real y no una vista de escritorio reducida.
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2B2B2B" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const user = session ? { nombre: session.nombre, email: session.email, isAdmin: isAdminEmail(session.email) } : null;
  // Solo consultamos la base de datos si hay sesión (en /login y /cambiar-password no aplica).
  const riskyStudents = session ? await getHighRiskStudents(await getScopeForUser({ id: session.sub, email: session.email, nombre: session.nombre })) : [];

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
        <AppShell user={user} riskyStudents={riskyStudents}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
