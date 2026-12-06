"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "@/components/ThemeToggle";
import Icon from "@/components/Icon";
import { initials } from "@/components/ui";
import { modulesFor, moduleForPath } from "@/lib/nav";
import type { SessionUser } from "@/components/AppShell";

/**
 * BARRA SUPERIOR: logo + módulos principales (pestañas con subrayado en el activo) y, a la derecha,
 * avisos (campana con contador), modo claro/oscuro y avatar del usuario.
 * En el celular se divide en dos filas: marca + herramientas arriba y los módulos (con desplazamiento) abajo.
 */
export default function TopNav({ user, alertCount = 0 }: { user: SessionUser | null; alertCount?: number }) {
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
              <Icon name={m.icon} size={16} />
              <span>{m.label}</span>
            </Link>
          ))}
        </nav>
        <div className="topnav-tools">
          <Link href="/alertas" className="icon-btn" aria-label={alertCount ? `Alertas (${alertCount})` : "Alertas"} title="Alertas">
            <Icon name="bell" size={19} />
            {alertCount > 0 && <span className="notif-badge">{alertCount > 99 ? "99+" : alertCount}</span>}
          </Link>
          <ThemeToggle className="icon-btn theme-toggle" />
          {user && <Link href="/perfil" className="topnav-avatar" title="Mi perfil" aria-label={`Mi perfil (${user.nombre})`}>{initials(user.nombre)}</Link>}
        </div>
      </div>
    </header>
  );
}
