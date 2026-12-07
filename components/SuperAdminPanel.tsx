"use client";
import { useMemo, useState, useTransition } from "react";
import { fmtDate } from "@/components/ui";
import { useDialog } from "@/components/Dialog";
import { setAdminRoleAction, type RolState } from "@/app/admin/super/actions";

export type CuentaRol = {
  id: string; nombre: string; email: string; habilitado: boolean; createdAt: string;
  /** super = super administrador · fijo = administrador definido en el código · admin = rol otorgado desde la página · coordinador */
  rol: "super" | "fijo" | "admin" | "coordinador";
};

const ROL_LABEL: Record<CuentaRol["rol"], string> = {
  super: "Super administrador", fijo: "Administrador (fijo)", admin: "Administrador", coordinador: "Coordinador",
};

type Filtro = "todos" | "admins" | "coordinadores";

/** Administración → Administradores. Solo el super administrador la ve: lista las cuentas y le permite dar o quitar el rol de administrador. */
export default function SuperAdminPanel({ cuentas }: { cuentas: CuentaRol[] }) {
  const dialog = useDialog();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [aviso, setAviso] = useState<RolState>();

  const nAdmins = cuentas.filter((c) => c.rol !== "coordinador").length;
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return cuentas.filter((c) => {
      if (filtro === "admins" && c.rol === "coordinador") return false;
      if (filtro === "coordinadores" && c.rol !== "coordinador") return false;
      return !t || c.nombre.toLowerCase().includes(t) || c.email.toLowerCase().includes(t);
    });
  }, [cuentas, q, filtro]);

  const cambiar = async (c: CuentaRol, esAdmin: boolean) => {
    const ok = await dialog.confirm({
      tone: esAdmin ? "warn" : "danger",
      title: esAdmin ? `¿Dar rol de administrador a ${c.nombre}?` : `¿Quitar el rol de administrador a ${c.nombre}?`,
      message: esAdmin
        ? <>{c.email} podrá ver todas las carreras y estudiantes, crear coordinadores, asignar permisos y ver la bitácora. No podrá cambiar quién es administrador.</>
        : <>{c.email} volverá a ser coordinador: solo verá las carreras que tenga asignadas y perderá el acceso a Administración.</>,
      confirmText: esAdmin ? "Dar rol" : "Quitar rol",
    });
    if (!ok) return;
    start(async () => setAviso(await setAdminRoleAction(c.id, esAdmin)));
  };

  return (
    <section className="card card-pad">
      <h3 className="section-title" style={{ fontSize: 16 }}>Quién puede ser administrador ({nAdmins} de {cuentas.length} cuentas)</h3>
      <p className="section-sub">
        Los administradores ven todas las carreras y gestionan coordinadores. Solo tú puedes darles o quitarles ese rol; el cambio se aplica de inmediato y queda en la bitácora.
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "4px 0 14px" }}>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o correo…" aria-label="Buscar cuenta" style={{ flex: "1 1 240px", maxWidth: 360 }} />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} aria-label="Filtrar por rol">
          <option value="todos">Todas las cuentas</option>
          <option value="admins">Solo administradores</option>
          <option value="coordinadores">Solo coordinadores</option>
        </select>
      </div>

      {aviso && <div className={`notice ${aviso.ok ? "notice-ok" : "notice-err"}`} style={{ marginBottom: 12 }}>{aviso.message}</div>}

      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Creada</th><th></th></tr></thead>
          <tbody>
            {visibles.map((c) => (
              <tr key={c.id} style={c.habilitado ? undefined : { opacity: 0.75 }}>
                <td><b>{c.nombre}</b></td>
                <td className="muted">{c.email}</td>
                <td><span className={`badge ${c.rol === "coordinador" ? "" : "b-ok"}`}>{ROL_LABEL[c.rol]}</span></td>
                <td className="muted">{c.habilitado ? "Habilitada" : "Deshabilitada"}</td>
                <td className="muted">{fmtDate(c.createdAt)}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {c.rol === "coordinador" && (
                    <button type="button" className="btn btn-sm btn-primary" disabled={pending || !c.habilitado} title={c.habilitado ? undefined : "Habilita la cuenta primero"} onClick={() => cambiar(c, true)}>
                      Dar rol de administrador
                    </button>
                  )}
                  {c.rol === "admin" && (
                    <button type="button" className="btn btn-sm btn-danger" disabled={pending} onClick={() => cambiar(c, false)}>Quitar rol</button>
                  )}
                  {(c.rol === "super" || c.rol === "fijo") && <span className="muted" style={{ fontSize: 12 }}>{c.rol === "super" ? "No modificable" : "Definido en el código"}</span>}
                </td>
              </tr>
            ))}
            {visibles.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 18 }}>No hay cuentas que coincidan.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
