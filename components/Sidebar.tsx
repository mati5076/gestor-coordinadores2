"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import Icon from "@/components/Icon";
import { initials } from "@/components/ui";
import { moduleForPath, activeSub, subHref, subsFor } from "@/lib/nav";
import type { SessionUser } from "@/components/AppShell";

const COLLAPSE_KEY = "sidebar-collapsed";

/**
 * NAVBAR LATERAL (secundario): cambia solo según el módulo elegido en la barra superior.
 * Se puede contraer (solo iconos); el perfil del usuario queda siempre abajo.
 */
export default function Sidebar({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const mod = moduleForPath(pathname);
  const subs = mod ? subsFor(mod, user) : [];
  const activa = mod ? activeSub(mod, pathname, params.get("vista"), subs) : undefined;
  // En el panel general del administrador, el filtro «ver como coordinador» se conserva al cambiar de opción lateral.
  const coordinador = pathname === "/" && user?.isAdmin ? params.get("coordinador") : null;
  const hrefDe = (s: (typeof subs)[number]) => {
    const h = subHref(mod!, s);
    return coordinador ? `${h}${h.includes("?") ? "&" : "?"}coordinador=${encodeURIComponent(coordinador)}` : h;
  };

  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1"); } catch { /* sin almacenamiento: queda expandido */ }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch { /* idem */ }
      return !c;
    });

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`} aria-label="Menú de la sección">
      <div className="side-head">
        {mod && (
          <span className="side-title">
            <Icon name={mod.icon} size={16} />
            <span className="side-label">{mod.sideTitle}</span>
          </span>
        )}
        <button type="button" className="side-collapse" onClick={toggle} aria-label={collapsed ? "Expandir menú" : "Contraer menú"} title={collapsed ? "Expandir menú" : "Contraer menú"}>
          <Icon name={collapsed ? "chevronsRight" : "chevronsLeft"} size={17} />
        </button>
      </div>

      <nav className="side-nav" data-tour="subnav">
        {subs.map((s) => {
          const on = activa === s;
          return (
            <Fragment key={`${s.path ?? ""}|${s.vista}`}>
              {s.group && <div className="side-group" role="presentation"><span className="side-label">{s.group}</span></div>}
              <Link href={hrefDe(s)} title={s.label} aria-current={on ? "page" : undefined} className={`side-item ${on ? "active" : ""}`}>
                <Icon name={s.icon} size={18} />
                <span className="side-label">{s.label}</span>
              </Link>
            </Fragment>
          );
        })}
      </nav>

      {user && (
        <div className="user-badge" data-tour="user">
          <Link href="/perfil" className="user-badge-link" title="Mi perfil" aria-label={`Mi perfil (${user.nombre})`}>
            <div className="avatar">{initials(user.nombre)}</div>
            <div className="user-badge-text side-label">
              <b>{user.nombre}</b>
              <span title={user.email}>{user.rol ? `(${user.rol})` : user.email}</span>
            </div>
          </Link>
          <LogoutButton className="logout-btn" />
        </div>
      )}
    </aside>
  );
}
