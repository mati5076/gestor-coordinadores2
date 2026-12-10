"use client";
import { useRef, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { fmtDate } from "@/components/ui";
import { useDialog } from "@/components/Dialog";
import { createCoordinatorAction, resendInviteAction, revealTempPasswordAction, setUserEnabledAction, createCarreraAction, deleteCarreraAction, setCarreraAreaAction, setCoordinatorCarrerasAction, setCoordinatorPermisosAction, type CrearState } from "@/app/admin/usuarios/actions";
import { PERMISOS, PANEL_BLOQUES, type PanelClave } from "@/lib/permisos";
import DescargaReporte from "@/components/DescargaReporte";
import { setAdminRoleAction } from "@/app/admin/super/actions";
import { ROL_NOMBRE, type Rol } from "@/lib/roles";
import { limpiarNombre, NOMBRE_MIN, NOMBRE_MAX } from "@/lib/validacion";

export type UserRow = {
  id: string; nombre: string; email: string; createdAt: string; isAdmin: boolean; rol: Rol; adminOtorgado: boolean; habilitado: boolean; tempPendiente: boolean; tempPasswordAt: string | null; carreraIds: string[];
  permEliminar: boolean; permImportar: boolean; permExportar: boolean; panelOcultos: PanelClave[];
};
export type CarreraRow = { id: string; nombre: string; area: string | null; estudiantes: number };
export type AdminSeccion = "carreras" | "coordinadores" | "permisos" | "nuevo" | "cuentas" | "fichas";

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear cuenta"}</button>;
}

function Notice({ state }: { state: CrearState }) {
  if (!state) return null;
  return (
    <div className={`notice ${state.ok ? "notice-ok" : "notice-err"}`}>
      {state.message}
      {state.temp && (
        <input readOnly value={state.temp} onFocus={(e) => e.currentTarget.select()} style={{ marginTop: 8, width: "100%", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 15, letterSpacing: 1 }} />
      )}
    </div>
  );
}


/** Contraseña temporal de un coordinador: se descifra en el servidor solo cuando el administrador pulsa «Ver». */
function TempPasswordCell({ user }: { user: UserRow }) {
  const [valor, setValor] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [busy, start] = useTransition();
  if (user.isAdmin) return <span className="muted">—</span>;
  if (!user.tempPendiente) return <span className="muted">Ya definió la suya</span>;
  if (valor) {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <code style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 14, letterSpacing: 0.5, background: "var(--bg-soft, rgba(127,127,127,.12))", padding: "3px 8px", borderRadius: 6, userSelect: "all" }}>{valor}</code>
        <button type="button" className="btn btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(valor); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sin portapapeles */ } }}>{copiado ? "Copiada" : "Copiar"}</button>
        <button type="button" className="btn btn-sm" onClick={() => setValor(null)}>Ocultar</button>
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span className="badge" style={{ background: "var(--amarillo-tint, #FFF1C4)", color: "var(--warn-text, #8A5E00)" }}>Pendiente de cambio</span>
      <button type="button" className="btn btn-sm" disabled={busy}
        onClick={() => start(async () => { const r = await revealTempPasswordAction(user.id); if (r.ok && r.temp) { setValor(r.temp); setMsg(null); } else setMsg(r.message ?? "No se pudo leer."); })}>
        {busy ? "…" : "Ver contraseña"}
      </button>
      {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
    </span>
  );
}

/** Tarjeta de una sección de Administración. La sección visible la elige el menú lateral (?vista=…). */
function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="card card-pad">
      <h3 className="section-title" style={{ fontSize: 16 }}>{title}</h3>
      {sub && <p className="section-sub">{sub}</p>}
      <div>{children}</div>
    </section>
  );
}

/** Una carrera con su área editable (se guarda con el botón o con Enter) y el botón para eliminarla. */
function CarreraFila({ c, pending, onDelete }: { c: CarreraRow; pending: boolean; onDelete: () => void }) {
  const [area, setArea] = useState(c.area ?? "");
  const [state, setState] = useState<CrearState>();
  const [saving, startSave] = useTransition();
  const cambio = area.trim() !== (c.area ?? "");
  const guardar = () => startSave(async () => setState(await setCarreraAreaAction(c.id, area)));
  return (
    <div className="carrera-row">
      <span className="cr-name">{c.nombre} <span className="muted" style={{ fontWeight: 400, fontSize: 11.5 }}>· {c.estudiantes} est.</span></span>
      <input
        list="areas-existentes" value={area} placeholder="Área (ej. Informática y Telecomunicaciones)" aria-label={`Área de ${c.nombre}`} autoComplete="off"
        onChange={(e) => setArea(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && cambio) { e.preventDefault(); guardar(); } }}
      />
      <button type="button" className="btn btn-primary btn-sm" disabled={saving || !cambio} onClick={guardar}>{saving ? "Guardando…" : "Guardar área"}</button>
      <button type="button" className="chip-x" aria-label={`Eliminar ${c.nombre}`} title="Eliminar carrera" disabled={pending} onClick={onDelete}>✕</button>
      {state && <div style={{ flex: "1 0 100%" }}><Notice state={state} /></div>}
    </div>
  );
}

function CarrerasPanel({ carreras }: { carreras: CarreraRow[] }) {
  const dialog = useDialog();
  const areas = [...new Set(carreras.map((c) => c.area).filter((a): a is string => !!a))].sort((a, b) => a.localeCompare(b, "es"));
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useFormState(async (prev: CrearState, fd: FormData) => {
    const r = await createCarreraAction(prev, fd);
    if (r?.ok) formRef.current?.reset();
    return r;
  }, undefined);
  const [delState, setDelState] = useState<CrearState>();
  const [pending, start] = useTransition();

  return (
    <>
      <p className="section-sub" style={{ marginTop: 0 }}>
        Estas carreras aparecen en la lista desplegable al crear o editar estudiantes y son las que puedes asignar a cada coordinador. El <b>área</b> agrupa carreras para navegar por Estudiantes y Atenciones.
      </p>
      <form ref={formRef} action={action} style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 12 }}>
        <input required name="nombre" placeholder="Ej: Ingeniería en Telecomunicaciones" autoComplete="off" style={{ flex: "1 1 260px", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }} />
        <button type="submit" className="btn btn-primary">+ Agregar carrera</button>
      </form>
      <Notice state={state} />
      {carreras.length === 0 ? (
        <div className="empty-state">Aún no hay carreras. Agrega la primera.</div>
      ) : (
        <div>
          <datalist id="areas-existentes">{areas.map((a) => <option key={a} value={a} />)}</datalist>
          {carreras.some((c) => !c.area) && (
            <div className="notice notice-warn">Las carreras sin área aparecen como «Sin área asignada» en Estudiantes → por área y Atenciones → por área.</div>
          )}
          {carreras.map((c) => (
            <CarreraFila key={c.id} c={c} pending={pending} onDelete={async () => {
              const ok = await dialog.confirm({
                tone: "danger", title: `¿Eliminar la carrera «${c.nombre}»?`,
                message: "Se quitará también de los coordinadores que la tengan asignada.", confirmText: "Eliminar",
              });
              if (!ok) return;
              start(async () => setDelState(await deleteCarreraAction(c.id)));
            }} />
          ))}
        </div>
      )}
      {delState && <div style={{ marginTop: 12 }}><Notice state={delState} /></div>}
    </>
  );
}

/** Una fila desplegable por coordinador con las carreras que puede atender. */
function CoordinadorCarreras({ user, carreras }: { user: UserRow; carreras: CarreraRow[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set(user.carreraIds));
  const [state, setState] = useState<CrearState>();
  const [pending, start] = useTransition();
  const guardadas = user.carreraIds.filter((id) => carreras.some((c) => c.id === id));
  const cambio = sel.size !== guardadas.length || guardadas.some((id) => !sel.has(id));

  const toggle = (id: string) => setSel((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const nombres = carreras.filter((c) => guardadas.includes(c.id)).map((c) => c.nombre);

  return (
    <details className="coord-row">
      <summary>
        <span style={{ flex: 1, minWidth: 0 }}>
          <NombreRol nombre={user.nombre} rol="coordinador" /> <span className="muted">· {user.email}</span>
          <span className="coord-summary">{nombres.length ? nombres.join(" · ") : "Sin carreras asignadas"}</span>
        </span>
        <span className="badge" style={nombres.length ? { background: "var(--verde-tint)", color: "var(--ok-text)" } : { background: "var(--amarillo-tint)", color: "var(--warn-text)" }}>
          {nombres.length} carrera{nombres.length === 1 ? "" : "s"}
        </span>
      </summary>
      <div className="coord-body">
        {carreras.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Primero agrega carreras en la sección «Carreras».</p>
        ) : (
          <>
            <div className="check-grid">
              {carreras.map((c) => (
                <label key={c.id} className="check-row" style={{ margin: 0 }}>
                  <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
                  {c.nombre}
                </label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={pending || !cambio} onClick={() => start(async () => setState(await setCoordinatorCarrerasAction(user.id, [...sel])))}>
                {pending ? "Guardando…" : "Guardar carreras"}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setSel(new Set(carreras.map((c) => c.id)))}>Marcar todas</button>
              <button type="button" className="btn btn-sm" onClick={() => setSel(new Set())}>Quitar todas</button>
            </div>
            {state && <div style={{ marginTop: 10 }}><Notice state={state} /></div>}
          </>
        )}
      </div>
    </details>
  );
}

/** Una fila desplegable por coordinador: qué acciones puede hacer y qué bloques del panel general ve. */
function CoordinadorPermisos({ user }: { user: UserRow }) {
  const inicial = { eliminar: user.permEliminar, importar: user.permImportar, exportar: user.permExportar };
  const [perm, setPerm] = useState(inicial);
  const visiblesIniciales = PANEL_BLOQUES.map((b) => b.clave).filter((c) => !user.panelOcultos.includes(c));
  const [visibles, setVisibles] = useState<Set<string>>(new Set(visiblesIniciales));
  const [state, setState] = useState<CrearState>();
  const [pending, start] = useTransition();
  // «Guardado» = lo que está en la base (se actualiza tras guardar); así el botón se deshabilita cuando no hay cambios.
  const [guardado, setGuardado] = useState<{ eliminar: boolean; importar: boolean; exportar: boolean; visibles: string[] }>({ ...inicial, visibles: visiblesIniciales });
  const cambio =
    perm.eliminar !== guardado.eliminar || perm.importar !== guardado.importar || perm.exportar !== guardado.exportar ||
    visibles.size !== guardado.visibles.length || guardado.visibles.some((c) => !visibles.has(c));

  const toggleVisible = (c: string) => setVisibles((prev) => { const n = new Set(prev); n.has(c) ? n.delete(c) : n.add(c); return n; });
  const nPermisos = [guardado.eliminar, guardado.importar, guardado.exportar].filter(Boolean).length;
  const nOcultos = PANEL_BLOQUES.length - guardado.visibles.length;

  function guardar() {
    start(async () => {
      const r = await setCoordinatorPermisosAction(user.id, { ...perm, panelVisibles: [...visibles] });
      setState(r);
      if (r?.ok) setGuardado({ ...perm, visibles: [...visibles] });
    });
  }

  return (
    <details className="coord-row">
      <summary>
        <span style={{ flex: 1, minWidth: 0 }}>
          <NombreRol nombre={user.nombre} rol="coordinador" /> <span className="muted">· {user.email}</span>
          <span className="coord-summary">
            {[guardado.eliminar && "elimina / restaura", guardado.importar && "importa", guardado.exportar && "exporta"].filter(Boolean).join(" · ") || "Sin permisos especiales"}
            {nOcultos > 0 ? ` · ${nOcultos} bloque${nOcultos === 1 ? "" : "s"} del panel oculto${nOcultos === 1 ? "" : "s"}` : ""}
          </span>
        </span>
        <span className="badge" style={nPermisos ? { background: "var(--verde-tint)", color: "var(--ok-text)" } : { background: "var(--amarillo-tint)", color: "var(--warn-text)" }}>
          {nPermisos} de {PERMISOS.length} permisos
        </span>
      </summary>
      <div className="coord-body">
        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-soft)", marginBottom: 6 }}>ACCIONES PERMITIDAS</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {PERMISOS.map((p) => (
            <label key={p.clave} className="check-row" style={{ margin: 0, alignItems: "flex-start" }}>
              <input type="checkbox" checked={perm[p.clave]} onChange={(e) => setPerm((prev) => ({ ...prev, [p.clave]: e.target.checked }))} />
              <span><b>{p.label}</b><br /><span className="muted" style={{ fontSize: 12 }}>{p.desc}</span></span>
            </label>
          ))}
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-soft)", margin: "16px 0 4px" }}>PARÁMETROS VISIBLES EN SU PANEL GENERAL <span style={{ fontWeight: 400 }}>(opcional)</span></div>
        <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>Desmarca los bloques que no quieres que vea. Por defecto ve todos.</p>
        {(["Indicadores", "Estadísticas"] as const).map((grupo) => (
          <div key={grupo} style={{ marginBottom: 8 }}>
            <div className="muted" style={{ fontSize: 11.5, marginBottom: 4 }}>{grupo}</div>
            <div className="check-grid">
              {PANEL_BLOQUES.filter((b) => b.grupo === grupo).map((b) => (
                <label key={b.clave} className="check-row" style={{ margin: 0 }}>
                  <input type="checkbox" checked={visibles.has(b.clave)} onChange={() => toggleVisible(b.clave)} />
                  {b.label}
                </label>
              ))}
            </div>
          </div>
        ))}

        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={pending || !cambio} onClick={guardar}>{pending ? "Guardando…" : "Guardar permisos"}</button>
          <button type="button" className="btn btn-sm" onClick={() => { setPerm({ eliminar: true, importar: true, exportar: true }); setVisibles(new Set(PANEL_BLOQUES.map((b) => b.clave))); }}>Dar todos</button>
          <button type="button" className="btn btn-sm" onClick={() => setPerm({ eliminar: false, importar: false, exportar: false })}>Quitar acciones</button>
        </div>
        {state && <div style={{ marginTop: 10 }}><Notice state={state} /></div>}
      </div>
    </details>
  );
}

/** Nombre con su rol al lado: «Kevin Ibarra (coordinador)», «Admin (administrador)». */
function NombreRol({ nombre, rol }: { nombre: string; rol: Rol }) {
  return <><b>{nombre}</b> <span className="muted">({ROL_NOMBRE[rol]})</span></>;
}

export default function AdminUsers({ users, carreras, seccion, esSuperAdmin = false, miId }: { users: UserRow[]; carreras: CarreraRow[]; seccion?: string; /** Solo el super administrador ve los botones para dar o quitar el rol de administrador. */ esSuperAdmin?: boolean; miId?: string }) {
  const sec: AdminSeccion = seccion === "coordinadores" || seccion === "permisos" || seccion === "nuevo" || seccion === "cuentas" || seccion === "fichas" ? seccion : "carreras";
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useFormState(async (prev: CrearState, fd: FormData) => {
    const r = await createCoordinatorAction(prev, fd);
    if (r?.ok) formRef.current?.reset();
    return r;
  }, undefined);
  const [rowState, setRowState] = useState<{ id: string; state: CrearState }>();
  const [pending, start] = useTransition();
  const coordinadores = users.filter((u) => !u.isAdmin);
  const dialog = useDialog();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {sec === "carreras" && <Panel title="Carreras" sub={`${carreras.length} en el catálogo · alimentan la lista desplegable de estudiantes`}>
        <CarrerasPanel carreras={carreras} />
      </Panel>}

      {sec === "coordinadores" && <Panel title="Carreras que atiende cada coordinador" sub="Cada coordinador solo ve a los estudiantes de las carreras que le asignes">
        {coordinadores.length === 0 ? (
          <div className="empty-state">Aún no hay coordinadores. Crea el primero en «Nuevo coordinador».</div>
        ) : (
          <div className="coord-list">
            {coordinadores.map((u) => <CoordinadorCarreras key={u.id} user={u} carreras={carreras} />)}
          </div>
        )}
      </Panel>}

      {sec === "permisos" && <Panel title="Permisos de coordinadores" sub="Asigna o revoca qué puede hacer cada coordinador y qué ve en su panel general">
        <p className="section-sub" style={{ marginTop: 0 }}>
          El administrador siempre puede todo. Los permisos se validan en el servidor y se aplican de inmediato; cada cambio queda en la bitácora.
          Las cuentas nuevas nacen sin permisos de eliminar, importar ni exportar.
        </p>
        {coordinadores.length === 0 ? (
          <div className="empty-state">Aún no hay coordinadores. Crea el primero en «Nuevo coordinador».</div>
        ) : (
          <div className="coord-list">
            {coordinadores.map((u) => <CoordinadorPermisos key={u.id} user={u} />)}
          </div>
        )}
      </Panel>}

      {sec === "fichas" && <Panel title="Fichas y reportes" sub="Descarga en PDF (formato INACAP) la ficha de cada coordinador o administrador con su panel general, o el panel general de todos">
        <p className="section-sub" style={{ marginTop: 0 }}>
          La <b>ficha</b> incluye los datos de la cuenta (rol, carreras, permisos y bloques ocultos) y su panel general tal como lo ve esa persona: indicadores, gráficos, estudiantes en riesgo y sus atenciones.
          Cada PDF trae además la explicación de qué mide cada bloque. Cada descarga queda en la bitácora.
        </p>
        <div className="coord-list">
          <div className="coord-row" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
            <div><b>Panel general de todos</b><div className="muted" style={{ fontSize: 12.5 }}>Todos los estudiantes y todas las atenciones</div></div>
            <DescargaReporte coordinador="global" />
          </div>
          <div className="coord-row" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
            <div><b>Todo en un solo archivo</b><div className="muted" style={{ fontSize: 12.5 }}>Panel global + la ficha con el panel de cada coordinador y administrador habilitado</div></div>
            <DescargaReporte coordinador="todos" />
          </div>
          {users.map((u) => (
            <div key={u.id} className="coord-row" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <div><NombreRol nombre={u.nombre} rol={u.rol} />{!u.habilitado && <span className="muted"> · deshabilitada</span>}<div className="muted" style={{ fontSize: 12.5 }}>{u.email} · {u.isAdmin ? "todas las carreras" : `${u.carreraIds.length} carrera${u.carreraIds.length === 1 ? "" : "s"}`}</div></div>
              <DescargaReporte coordinador={u.id} />
            </div>
          ))}
          {coordinadores.length === 0 && <div className="empty-state">Aún no hay coordinadores. Crea el primero en «Nuevo coordinador».</div>}
        </div>
      </Panel>}

      {sec === "nuevo" && <Panel title="Nuevo coordinador" sub="Crea la cuenta: se genera una contraseña temporal y se envía a su correo">
        <p className="section-sub" style={{ marginTop: 0 }}>
          Se crea la cuenta, se genera una <b>contraseña temporal</b> aleatoria y se envía al correo del coordinador. Al entrar por primera vez debe cambiarla.
          Tú puedes consultarla en «Cuentas» mientras no la cambie. Solo correos <b>@inacapmail.cl</b>.
          Después asígnale sus carreras en «Carreras por coordinador».
        </p>
        <form ref={formRef} action={action}>
          <div className="field-row">
            <div className="field">
              <label>Nombre completo</label>
              <input
                required name="nombre" autoComplete="off" minLength={NOMBRE_MIN} maxLength={NOMBRE_MAX}
                pattern="[\p{L}\p{M} ]+" title="Solo letras y espacios (sin números ni caracteres especiales)"
                onInput={(e) => { const el = e.currentTarget; const limpio = limpiarNombre(el.value); if (limpio !== el.value) el.value = limpio; }}
              />
              <small className="muted">Solo letras y espacios; no se aceptan números ni símbolos como @ &quot; ! | ° ¡ ? ¿ /</small>
            </div>
            <div className="field">
              <label>Correo institucional</label>
              <input required type="email" name="email" placeholder="nombre.apellido@inacapmail.cl" autoComplete="off" />
            </div>
          </div>
          <Notice state={state} />
          <div className="form-actions" style={{ justifyContent: "flex-start" }}>
            <SubmitButton />
          </div>
        </form>
      </Panel>}

      {sec === "cuentas" && <Panel title={`Cuentas (${users.length})`} sub={esSuperAdmin ? "Habilita, deshabilita, genera una contraseña temporal, descarga el panel de cada cuenta y decide quién es administrador" : "Habilita, deshabilita, genera una contraseña temporal nueva o consulta la vigente"}>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr><th>Nombre</th><th>Correo</th><th>Estado</th><th>Contraseña temporal</th><th>Creada</th><th></th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={u.habilitado ? undefined : { opacity: 0.75 }}>
                  <td><NombreRol nombre={u.nombre} rol={u.rol} /></td>
                  <td className="muted">{u.email}</td>
                  <td>
                    <span className="badge" style={u.habilitado ? { background: "var(--verde-tint)", color: "var(--ok-text)" } : { background: "var(--err-bg)", color: "var(--err-text)" }}>
                      {u.habilitado ? "Habilitado" : "Deshabilitado"}
                    </span>
                  </td>
                  <td><TempPasswordCell key={`${u.id}-${u.tempPasswordAt ?? ""}`} user={u} />{u.tempPendiente && u.tempPasswordAt && <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>Generada el {fmtDate(u.tempPasswordAt)}</div>}</td>
                  <td className="muted">{fmtDate(u.createdAt)}</td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center" }}>
                    {!u.isAdmin && (
                      <>
                        {u.habilitado && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={pending}
                            onClick={() => start(async () => setRowState({ id: u.id, state: await resendInviteAction(u.id) }))}
                          >
                            Nueva contraseña temporal
                          </button>
                        )}{" "}
                        <button
                          type="button"
                          className={`btn btn-sm ${u.habilitado ? "btn-danger" : "btn-primary"}`}
                          disabled={pending}
                          onClick={async () => {
                            if (u.habilitado) {
                              const ok = await dialog.confirm({
                                tone: "warn", title: `¿Deshabilitar a ${u.nombre}?`,
                                message: <>{u.email} no podrá iniciar sesión ni recibir correos hasta que la vuelvas a habilitar.</>, confirmText: "Deshabilitar",
                              });
                              if (!ok) return;
                            }
                            start(async () => setRowState({ id: u.id, state: await setUserEnabledAction(u.id, !u.habilitado) }));
                          }}
                        >
                          {u.habilitado ? "Deshabilitar" : "Habilitar"}
                        </button>
                      </>
                    )}
                    {esSuperAdmin && u.rol === "coordinador" && (
                      <button type="button" className="btn btn-sm btn-primary" disabled={pending || !u.habilitado} title={u.habilitado ? undefined : "Habilita la cuenta primero"}
                        onClick={async () => {
                          const ok = await dialog.confirm({
                            tone: "warn", title: `¿Hacer administrador a ${u.nombre}?`,
                            message: <>{u.email} podrá ver todas las carreras y estudiantes, crear coordinadores, asignar permisos y ver la bitácora. No podrá cambiar quién es administrador.</>, confirmText: "Hacer administrador",
                          });
                          if (ok) start(async () => setRowState({ id: u.id, state: await setAdminRoleAction(u.id, true) }));
                        }}>
                        Hacer administrador
                      </button>
                    )}
                    {esSuperAdmin && u.adminOtorgado && u.id !== miId && (
                      <button type="button" className="btn btn-sm btn-danger" disabled={pending}
                        onClick={async () => {
                          const ok = await dialog.confirm({
                            tone: "danger", title: `¿Quitar el rol de administrador a ${u.nombre}?`,
                            message: <>{u.email} volverá a ser coordinador: solo verá las carreras que tenga asignadas y perderá el acceso a Administración.</>, confirmText: "Quitar administrador",
                          });
                          if (ok) start(async () => setRowState({ id: u.id, state: await setAdminRoleAction(u.id, false) }));
                        }}>
                        Quitar administrador
                      </button>
                    )}
                    <DescargaReporte coordinador={u.id} compact />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rowState && <div style={{ marginTop: 12 }}><Notice state={rowState.state} /></div>}
      </Panel>}
    </div>
  );
}
