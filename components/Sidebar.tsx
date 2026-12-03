"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import Icon from "@/components/Icon";
import { initials } from "@/components/ui";
import { moduleForPath, activeSub, subHref } from "@/lib/nav";
import type { SessionUser } from "@/components/AppShell";

const COLLAPSE_KEY = "sidebar-collapsed";

/**
 * NAVBAR LATERAL (secundario): cambia solo según el módulo elegido en la barra superior.
 * Se puede contraer (solo iconos); el perfil del usuario queda siempre abajo.
 */
export default function Sidebar({ user, onNavigate }: { user: SessionUser | null; onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const mod = moduleForPath(pathname);
  const activa = mod ? activeSub(mod, pathname, params.get("vista")) : undefined;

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
        {mod?.sub.map((s) => {
          const on = activa === s;
          return (
            <Fragment key={`${s.path ?? ""}|${s.vista}`}>
              {s.group && <div className="side-group" role="presentation"><span className="side-label">{s.group}</span></div>}
              <Link href={subHref(mod, s)} onClick={onNavigate} title={s.label} aria-current={on ? "page" : undefined} className={`side-item ${on ? "active" : ""}`}>
                <Icon name={s.icon} size={18} />
                <span className="side-label">{s.label}</span>
              </Link>
            </Fragment>
          );
        })}
      </nav>

      {user && (
        <div className="user-badge" data-tour="user">
          <div className="avatar" title={user.nombre}>{initials(user.nombre)}</div>
          <div className="user-badge-text side-label">
            <b>{user.nombre}</b>
            <span>{user.email}</span>
          </div>
          <LogoutButton className="logout-btn" />
        </div>
      )}
    </aside>
  );
}
