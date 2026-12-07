"use client";
import { useMemo, useState, useTransition } from "react";
import { fmtDate } from "@/components/ui";
import { useDialog } from "@/components/Dialog";
import DescargaReporte from "@/components/DescargaReporte";
import { ROL_NOMBRE } from "@/lib/roles";
import { setAdminRoleAction, type RolState } from "@/app/admin/super/actions";

export type CuentaRol = {
  id: string; nombre: string; email: string; habilitado: boolean; createdAt: string;
  /** Carreras asignadas (solo cuenta para los coordinadores: un administrador ve todas). */
  nCarreras: number;
  /** super = super administrador (definido en el código) · admin = rol otorgado desde esta página · coordinador */
  rol: "super" | "admin" | "coordinador";
};

const ROL_LABEL: Record<CuentaRol["rol"], string> = { super: "Super administrador", admin: "Administrador", coordinador: "Coordinador" };
const ROL_BADGE: Record<CuentaRol["rol"], string> = { super: "badge abierto", admin: "badge cerrado", coordinador: "badge" };

type Filtro = "todos" | "admins" | "coordinadores";

/** Administración → Administradores. Solo el super administrador la ve: aquí da o quita el rol de administrador a cualquier cuenta. */
export default function SuperAdminPanel({ cuentas, totalCarreras }: { cuentas: CuentaRol[]; totalCarreras: number }) {
  const dialog = useDialog();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [trabajando, setTrabajando] = useState<string | null>(null); // fila en proceso
  const [aviso, setAviso] = useState<RolState>();

  const nSuper = cuentas.filter((c) => c.rol === "super").length;
  const nAdmins = cuentas.filter((c) => c.rol === "admin").length;
  const nCoords = cuentas.filter((c) => c.rol === "coordinador").length;
  const nDeshabilitadas = cuentas.filter((c) => !c.habilitado).length;

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    const orden = { super: 0, admin: 1, coordinador: 2 } as const;
    return cuentas
      .filter((c) => {
        if (filtro === "admins" && c.rol === "coordinador") return false;
        if (filtro === "coordinadores" && c.rol !== "coordinador") return false;
        return !t || c.nombre.toLowerCase().includes(t) || c.email.toLowerCase().includes(t);
      })
      // Primero quienes ya tienen rol de administrador; dentro de cada grupo, por nombre.
      .sort((a, b) => orden[a.rol] - orden[b.rol] || a.nombre.localeCompare(b.nombre, "es"));
  }, [cuentas, q, filtro]);

  const cambiar = async (c: CuentaRol, esAdmin: boolean) => {
    const ok = await dialog.confirm({
      tone: esAdmin ? "warn" : "danger",
      title: esAdmin ? `¿Dar rol de administrador a ${c.nombre}?` : `¿Quitar el rol de administrador a ${c.nombre}?`,
      message: esAdmin
        ? <>{c.email} podrá ver todas las carreras y estudiantes, crear coordinadores, asignar permisos y ver la bitácora. No podrá cambiar quién es administrador.</>
        : <>{c.email} volverá a ser coordinador: solo verá las carreras que tenga asignadas y perderá el acceso a Administración. El cambio se aplica de inmediato.</>,
      confirmText: esAdmin ? "Dar rol" : "Quitar rol",
    });
    if (!ok) return;
    setAviso(undefined);
    setTrabajando(c.id);
    start(async () => {
      try { setAviso(await setAdminRoleAction(c.id, esAdmin)); }
      catch { setAviso({ ok: false, message: "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.", id: c.id }); }
      finally { setTrabajando(null); }
    });
  };

  const pill = (f: Filtro, label: string, n: number) => (
    <button key={f} type="button" className={`btn btn-sm${filtro === f ? " btn-primary" : ""}`} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
      {label} <span style={{ opacity: 0.8 }}>({n})</span>
    </button>
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="grid kpi-grid-3">
        <div className="card kpi-card kpi-accent total"><span className="kpi-label">Administradores</span><span className="kpi-value">{nSuper + nAdmins}</span><span className="kpi-sub">{nSuper} super administrador · {nAdmins} con rol otorgado</span></div>
        <div className="card kpi-card kpi-accent"><span className="kpi-label">Coordinadores</span><span className="kpi-value">{nCoords}</span><span className="kpi-sub">Ven solo las carreras que tienen asignadas ({totalCarreras} en total)</span></div>
        <div className="card kpi-card kpi-accent medio"><span className="kpi-label">Cuentas deshabilitadas</span><span className="kpi-value">{nDeshabilitadas}</span><span className="kpi-sub">No pueden recibir el rol hasta que las habilites</span></div>
      </div>

      <section className="card card-pad">
        <h3 className="section-title" style={{ fontSize: 16 }}>Quién puede ser administrador</h3>
        <p className="section-sub">
          Los administradores ven todas las carreras y gestionan coordinadores. Solo tú puedes darles o quitarles ese rol: no hay correos fijos en el código, todo se decide aquí.
          El cambio se aplica de inmediato (la persona no necesita volver a iniciar sesión) y queda en la bitácora.
        </p>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "4px 0 14px" }}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o correo…" aria-label="Buscar cuenta" style={{ flex: "1 1 240px", maxWidth: 360 }} />
          <div role="group" aria-label="Filtrar por rol" style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
            {pill("todos", "Todas", cuentas.length)}
            {pill("admins", "Administradores", nSuper + nAdmins)}
            {pill("coordinadores", "Coordinadores", nCoords)}
          </div>
        </div>

        <div aria-live="polite">
          {aviso && (
            <div className={`notice ${aviso.ok ? "notice-ok" : "notice-err"}`} style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>{aviso.message}</span>
              <button type="button" className="btn btn-sm" onClick={() => setAviso(undefined)} aria-label="Cerrar aviso">×</button>
            </div>
          )}
        </div>

        <div style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Carreras</th><th>Estado</th><th>Creada</th><th></th></tr></thead>
            <tbody>
              {visibles.map((c) => {
                const ocupada = trabajando === c.id;
                return (
                  <tr key={c.id} style={c.habilitado ? undefined : { opacity: 0.75 }}>
                    <td><b>{c.nombre}</b> <span className="muted">({ROL_NOMBRE[c.rol]})</span></td>
                    <td className="muted">{c.email}</td>
                    <td><span className={ROL_BADGE[c.rol]}>{ROL_LABEL[c.rol]}</span></td>
                    <td className="muted">{c.rol === "coordinador" ? (c.nCarreras === 0 ? "Sin asignar" : c.nCarreras) : "Todas"}</td>
                    <td className="muted">{c.habilitado ? "Habilitada" : "Deshabilitada"}</td>
                    <td className="muted">{fmtDate(c.createdAt)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <span style={{ marginRight: 8 }}><DescargaReporte coordinador={c.id} compact /></span>
                      {c.rol === "coordinador" && (
                        <button type="button" className="btn btn-sm btn-primary" disabled={pending || !c.habilitado} title={c.habilitado ? undefined : "Habilita la cuenta primero (Administración → Cuentas de usuarios)"} onClick={() => cambiar(c, true)}>
                          {ocupada ? "Guardando…" : "Dar rol de administrador"}
                        </button>
                      )}
                      {c.rol === "admin" && (
                        <button type="button" className="btn btn-sm btn-danger" disabled={pending} onClick={() => cambiar(c, false)}>
                          {ocupada ? "Guardando…" : "Quitar rol"}
                        </button>
                      )}
                      {c.rol === "super" && <span className="muted" style={{ fontSize: 12 }}>No modificable</span>}
                    </td>
                  </tr>
                );
              })}
              {visibles.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 18 }}>No hay cuentas que coincidan.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 0" }}>
          Si una cuenta aún no existe, créala primero en <b>Administración → Nuevo coordinador</b> y luego dale aquí el rol de administrador.
        </p>
      </section>

      <section className="card card-pad">
        <h3 className="section-title" style={{ fontSize: 16 }}>Descargar paneles (PDF)</h3>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span className="muted" style={{ fontSize: 12.5 }}>Panel general:</span><DescargaReporte coordinador="global" compact /></span>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span className="muted" style={{ fontSize: 12.5 }}>Todo en un archivo (general + cada cuenta):</span><DescargaReporte coordinador="todos" compact /></span>
          <span className="muted" style={{ fontSize: 12.5 }}>El panel de cada persona se descarga con el botón «PDF» de su fila.</span>
        </div>
      </section>
    </div>
  );
}
