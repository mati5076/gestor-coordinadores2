"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "@/components/ThemeToggle";
import Icon from "@/components/Icon";
import { modulesFor, moduleForPath } from "@/lib/nav";
import type { SessionUser } from "@/components/AppShell";

/**
 * NAVBAR SUPERIOR: los módulos principales. Está en todas las páginas y resalta el módulo actual.
 * A la derecha va el botón de modo oscuro / modo normal. En el celular la barra se divide en dos filas: marca + botón de tema arriba y los módulos (con desplazamiento) abajo.
 */
export default function TopNav({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const modules = modulesFor(!!user?.isAdmin);
  const active = moduleForPath(pathname);

  return (
    <header className="topnav" data-tour="nav">
      <div className="topnav-row">
        <Link href="/" className="topnav-brand" aria-label="Seguimiento — ir al panel general">
          <span className="brand-mark">SE</span>
          <span className="topnav-brand-text">
            <b>Seguimiento</b>
            <span>Atención estudiantil</span>
          </span>
        </Link>
        <nav className="topnav-tabs" aria-label="Módulos principales">
          {modules.map((m) => (
            <Link key={m.key} href={m.href} className={`topnav-tab ${active?.key === m.key ? "active" : ""}`} aria-current={active?.key === m.key ? "page" : undefined}>
              <Icon name={m.icon} size={17} />
              <span>{m.label}</span>
            </Link>
          ))}
        </nav>
        <ThemeToggle className="icon-btn theme-toggle" />
      </div>
    </header>
  );
}
