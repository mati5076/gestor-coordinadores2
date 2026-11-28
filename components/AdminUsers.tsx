"use client";
import { useRef, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { fmtDate } from "@/components/ui";
import { createCoordinatorAction, resendInviteAction, setUserEnabledAction, createCarreraAction, deleteCarreraAction, setCoordinatorCarrerasAction, type CrearState } from "@/app/admin/usuarios/actions";

export type UserRow = { id: string; nombre: string; email: string; createdAt: string; isAdmin: boolean; habilitado: boolean; carreraIds: string[] };
export type CarreraRow = { id: string; nombre: string; estudiantes: number };

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear cuenta"}</button>;
}

function Notice({ state }: { state: CrearState }) {
  if (!state) return null;
  return (
    <div className={`notice ${state.ok ? "notice-ok" : "notice-err"}`}>
      {state.message}
      {state.link && (
        <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} style={{ marginTop: 8, width: "100%", fontSize: 12 }} />
      )}
    </div>
  );
}


/** Panel desplegable: se abre y cierra con el título. */
function Panel({ title, sub, defaultOpen = true, children }: { title: string; sub?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <details className="card acc" open={defaultOpen}>
      <summary>
        <span>
          <b className="acc-title">{title}</b>
          {sub && <span className="acc-sub">{sub}</span>}
        </span>
      </summary>
      <div className="acc-body">{children}</div>
    </details>
  );
}

function CarrerasPanel({ carreras }: { carreras: CarreraRow[] }) {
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
        Estas carreras aparecen en la lista desplegable al crear o editar estudiantes y son las que puedes asignar a cada coordinador.
      </p>
      <form ref={formRef} action={action} style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 12 }}>
        <input required name="nombre" placeholder="Ej: Ingeniería en Telecomunicaciones" autoComplete="off" style={{ flex: "1 1 260px", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }} />
        <button type="submit" className="btn btn-primary">+ Agregar carrera</button>
      </form>
      <Notice state={state} />
      {carreras.length === 0 ? (
        <div className="empty-state">Aún no hay carreras. Agrega la primera.</div>
      ) : (
        <div className="chip-list">
          {carreras.map((c) => (
            <span className="carrera-chip" key={c.id}>
              {c.nombre}
              <span className="muted" style={{ fontSize: 11.5 }}>{c.estudiantes} est.</span>
              <button
                type="button"
                className="chip-x"
                aria-label={`Eliminar ${c.nombre}`}
                title="Eliminar carrera"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`¿Eliminar la carrera "${c.nombre}"? Se quitará también de los coordinadores que la tengan asignada.`)) return;
                  start(async () => setDelState(await deleteCarreraAction(c.id)));
                }}
              >
                ✕
              </button>
            </span>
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
          <b>{user.nombre}</b> <span className="muted">· {user.email}</span>
          <span className="coord-summary">{nombres.length ? nombres.join(" · ") : "Sin carreras asignadas"}</span>
        </span>
        <span className="badge" style={nombres.length ? { background: "var(--verde-tint)", color: "#1E7A32" } : { background: "var(--amarillo-tint)", color: "#8A6100" }}>
          {nombres.length} carrera{nombres.length === 1 ? "" : "s"}
        </span>
      </summary>
      <div className="coord-body">
        {carreras.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Primero agrega carreras en la sección de arriba.</p>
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

export default function AdminUsers({ users, carreras }: { users: UserRow[]; carreras: CarreraRow[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useFormState(async (prev: CrearState, fd: FormData) => {
    const r = await createCoordinatorAction(prev, fd);
    if (r?.ok) formRef.current?.reset();
    return r;
  }, undefined);
  const [rowState, setRowState] = useState<{ id: string; state: CrearState }>();
  const [pending, start] = useTransition();
  const coordinadores = users.filter((u) => !u.isAdmin);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <Panel title="Carreras" sub={`${carreras.length} en el catálogo · alimentan la lista desplegable de estudiantes`}>
        <CarrerasPanel carreras={carreras} />
      </Panel>

      <Panel title="Carreras que atiende cada coordinador" sub="Cada coordinador solo ve a los estudiantes de las carreras que le asignes">
        {coordinadores.length === 0 ? (
          <div className="empty-state">Aún no hay coordinadores. Crea el primero más abajo.</div>
        ) : (
          <div className="coord-list">
            {coordinadores.map((u) => <CoordinadorCarreras key={u.id} user={u} carreras={carreras} />)}
          </div>
        )}
      </Panel>

      <Panel title="Nuevo coordinador" sub="Crea la cuenta y envíale el enlace para definir su contraseña" defaultOpen={false}>
        <p className="section-sub" style={{ marginTop: 0 }}>
          Se crea la cuenta y se le envía un correo con un enlace para que defina su propia contraseña. Solo correos <b>@inacapmail.cl</b>.
          Después asígnale sus carreras en la sección de arriba.
        </p>
        <form ref={formRef} action={action}>
          <div className="field-row">
            <div className="field">
              <label>Nombre completo</label>
              <input required name="nombre" autoComplete="off" />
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
      </Panel>

      <Panel title={`Cuentas (${users.length})`} sub="Habilita, deshabilita o reenvía el enlace de contraseña">
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr><th>Nombre</th><th>Correo</th><th>Estado</th><th>Creada</th><th></th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={u.habilitado ? undefined : { opacity: 0.75 }}>
                  <td><b>{u.nombre}</b>{u.isAdmin && <span className="muted"> · administrador</span>}</td>
                  <td className="muted">{u.email}</td>
                  <td>
                    <span className="badge" style={u.habilitado ? { background: "var(--verde-tint)", color: "#1E7A32" } : { background: "#FDECEC", color: "#B3261E" }}>
                      {u.habilitado ? "Habilitado" : "Deshabilitado"}
                    </span>
                  </td>
                  <td className="muted">{fmtDate(u.createdAt)}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {!u.isAdmin && (
                      <>
                        {u.habilitado && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={pending}
                            onClick={() => start(async () => setRowState({ id: u.id, state: await resendInviteAction(u.id) }))}
                          >
                            Enviar enlace de contraseña
                          </button>
                        )}{" "}
                        <button
                          type="button"
                          className={`btn btn-sm ${u.habilitado ? "btn-danger" : "btn-primary"}`}
                          disabled={pending}
                          onClick={() => {
                            if (u.habilitado && !confirm(`¿Deshabilitar ${u.email}? No podrá iniciar sesión ni recibir correos hasta que lo vuelvas a habilitar.`)) return;
                            start(async () => setRowState({ id: u.id, state: await setUserEnabledAction(u.id, !u.habilitado) }));
                          }}
                        >
                          {u.habilitado ? "Deshabilitar" : "Habilitar"}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rowState && <div style={{ marginTop: 12 }}><Notice state={rowState.state} /></div>}
      </Panel>
    </div>
  );
}
