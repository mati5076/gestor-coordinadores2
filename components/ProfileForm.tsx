"use client";
import { useEffect, useRef } from "react";
import { useFormState, useFormStatus } from "react-dom";
import PasswordInput from "@/components/PasswordInput";
import NewPasswordField from "@/components/NewPasswordField";
import { initials } from "@/components/ui";
import { updateNombreAction, changePasswordAction } from "@/app/perfil/actions";

function Submit({ idle, busy }: { idle: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? busy : idle}</button>;
}

function Msg({ s }: { s: { ok?: boolean; error?: string; info?: string } | undefined }) {
  if (s?.error) return <div className="auth-error">{s.error}</div>;
  if (s?.info) return <div className={`notice ${s.ok ? "notice-ok" : ""}`}>{s.info}</div>;
  return null;
}

/** «Mi perfil»: nombre editable, correo solo lectura y cambio de contraseña con confirmación y ojo para verla. */
export default function ProfileForm({ nombre, email, rol, temporal = false }: { nombre: string; email: string; rol: string; temporal?: boolean }) {
  const [nState, nAction] = useFormState(updateNombreAction, undefined);
  const [pState, pAction] = useFormState(changePasswordAction, undefined);
  const pwForm = useRef<HTMLFormElement>(null);
  // Tras cambiar la contraseña con éxito se vacían los campos.
  useEffect(() => { if (pState?.ok) pwForm.current?.reset(); }, [pState]);

  return (
    <>
      <div className="card card-pad profile-hero">
        <span className="profile-avatar">{initials(nombre)}</span>
        <div>
          <h2>{nombre}</h2>
          <p>{email}</p>
          <span className="kpi-pill blue">{rol}</span>
        </div>
      </div>

      {temporal && (
        <div className="notice notice-err" style={{ marginBottom: 16 }}>
          <b>Estás usando una contraseña temporal.</b> Por seguridad, cámbiala ahora por una propia: escribe la temporal como «contraseña actual» en el cuadro «Cambiar contraseña».
        </div>
      )}

      <div className="profile-grid">
        <div className="card card-pad">
          <h3 className="section-title">Datos personales</h3>
          <p className="section-sub">Puedes cambiar tu nombre. El correo institucional no se puede modificar.</p>
          <form action={nAction}>
            <div className="field">
              <label htmlFor="pf-nombre">Nombre</label>
              <input id="pf-nombre" name="nombre" required minLength={2} maxLength={80} defaultValue={nombre} autoComplete="name" />
            </div>
            <div className="field">
              <label htmlFor="pf-email">Correo institucional</label>
              <input id="pf-email" value={email} readOnly disabled aria-describedby="pf-email-help" />
              <small id="pf-email-help" className="muted">Solo lectura: lo administra el administrador de la plataforma.</small>
            </div>
            <Msg s={nState} />
            <Submit idle="Guardar nombre" busy="Guardando…" />
          </form>
        </div>

        <div className="card card-pad">
          <h3 className="section-title">Cambiar contraseña</h3>
          <p className="section-sub">Escribe la actual y la nueva dos veces. Usa el ojo para ver lo que escribes.</p>
          <form action={pAction} ref={pwForm}>
            <div className="field">
              <label htmlFor="pf-actual">Contraseña actual</label>
              <PasswordInput id="pf-actual" name="actual" required autoComplete="current-password" />
            </div>
            <div className="field">
              <label htmlFor="pf-pass">Contraseña nueva</label>
              <NewPasswordField id="pf-pass" name="password" />
            </div>
            <div className="field">
              <label htmlFor="pf-pass2">Confirmar contraseña nueva</label>
              <PasswordInput id="pf-pass2" name="password2" required autoComplete="new-password" />
            </div>
            <Msg s={pState} />
            <Submit idle="Cambiar contraseña" busy="Guardando…" />
          </form>
        </div>
      </div>
    </>
  );
}
