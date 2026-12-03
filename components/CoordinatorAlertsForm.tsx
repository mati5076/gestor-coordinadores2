"use client";
import { useFormState, useFormStatus } from "react-dom";
import { useState, useTransition } from "react";
import { saveCoordinatorBroadcast, sendAlertsToAllCoordinators, type ActionState } from "@/app/configuracion/actions";
import { useDialog } from "@/components/Dialog";
import type { RecipientPreview } from "@/lib/alert-email";

function Notice({ state }: { state: ActionState }) {
  if (!state) return null;
  return <div className={`notice ${state.ok ? "notice-ok" : "notice-err"}`}>{state.message}</div>;
}

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</button>;
}

/** Alcance de cada persona, en palabras: qué áreas/carreras recibe. */
function alcance(r: RecipientPreview) {
  if (r.isAdmin) return "Administrador · recibe las alertas de todas las áreas y carreras";
  if (r.nCarreras === 0) return "Sin carreras asignadas · no recibirá alertas";
  const areas = r.areas.join(", ");
  return `${areas} · ${r.nCarreras} carrera${r.nCarreras === 1 ? "" : "s"}`;
}

/** Configuración (solo administrador): enviar las alertas por correo a todos los coordinadores, cada uno según sus áreas. */
export default function CoordinatorAlertsForm({
  initialEnabled, smtpOk, recipients,
}: { initialEnabled: boolean; smtpOk: boolean; recipients: RecipientPreview[] }) {
  const dialog = useDialog();
  const [saveState, saveAction] = useFormState(saveCoordinatorBroadcast, undefined);
  const [sendState, setSendState] = useState<ActionState>();
  const [pending, start] = useTransition();
  const conAlertas = recipients.filter((r) => r.alertas > 0).length;

  async function enviarAhora() {
    const ok = await dialog.confirm({
      tone: "info",
      title: "¿Enviar ahora a todos los coordinadores?",
      message: <>Cada coordinador recibirá un correo con <b>todas</b> las alertas vigentes de sus carreras (el administrador, las de todas), aunque ya se le hayan avisado antes. Hoy hay {conAlertas} persona{conAlertas === 1 ? "" : "s"} con alertas.</>,
      confirmText: "Enviar correos",
      cancelText: "Cancelar",
    });
    if (!ok) return;
    start(async () => setSendState(await sendAlertsToAllCoordinators()));
  }

  return (
    <div className="card card-pad settings-card" data-tour="config-coordinadores">
      <h2 className="section-title">Alertas por correo a todos los coordinadores</h2>
      <p className="section-sub">
        Envía las alertas a cada coordinador, pero <b>solo las de las áreas y carreras que atiende</b>. El administrador recibe todas.
      </p>

      {!smtpOk && (
        <div className="notice notice-warn">
          El servidor aún no tiene SMTP configurado. Completa <code>SMTP_HOST</code>, <code>SMTP_USER</code> y <code>SMTP_PASS</code> en <code>.env</code> para poder enviar correos.
        </div>
      )}

      <form action={saveAction}>
        <label className="switch-row">
          <input type="checkbox" name="notifyAllCoordinators" defaultChecked={initialEnabled} />
          <div>
            <b>Enviar las alertas a todos los coordinadores</b>
            <span>Cada uno recibe un resumen con sus alertas nuevas, agrupadas por área (no se repite el aviso del mismo estudiante).</span>
          </div>
        </label>
        <Notice state={saveState} />
        <div className="form-actions" style={{ justifyContent: "flex-start", borderTop: "none", marginTop: 0, paddingTop: 0 }}>
          <SaveButton />
        </div>
      </form>

      <div style={{ marginTop: 18 }}>
        <div className="kpi-label" style={{ marginBottom: 8 }}>Quién recibiría los correos ({recipients.length})</div>
        {recipients.length === 0 ? (
          <div className="empty-state" style={{ padding: 20 }}>Aún no hay cuentas habilitadas.</div>
        ) : (
          <ul className="recipient-list">
            {recipients.map((r) => (
              <li key={r.id} className="recipient">
                <div className="recipient-main">
                  <b>{r.nombre}</b>
                  <span>{r.email}</span>
                  <span title={alcance(r)}>{alcance(r)}</span>
                </div>
                {r.alertas > 0 ? (
                  <span className={`badge ${r.altos > 0 ? "b-rojo" : "b-warn"}`}>{r.alertas} alerta{r.alertas === 1 ? "" : "s"}{r.altos > 0 ? ` · ${r.altos} alta${r.altos === 1 ? "" : "s"}` : ""}</span>
                ) : (
                  <span className={`badge ${!r.isAdmin && r.nCarreras === 0 ? "b-warn" : "b-ok"}`}>{!r.isAdmin && r.nCarreras === 0 ? "Sin carreras" : "Sin alertas"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn" disabled={pending || !smtpOk} onClick={enviarAhora}>
          {pending ? "Enviando…" : "Enviar ahora a todos los coordinadores"}
        </button>
        <div style={{ marginTop: 10 }}><Notice state={sendState} /></div>
      </div>
    </div>
  );
}
