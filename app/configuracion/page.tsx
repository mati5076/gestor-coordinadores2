import { Topbar } from "@/components/ui";
import AlertSettingsForm from "@/components/AlertSettingsForm";
import CoordinatorAlertsForm from "@/components/CoordinatorAlertsForm";
import { getAlertSettings, getRecipientPreview } from "@/lib/alert-email";
import { isSmtpConfigured } from "@/lib/mailer";
import { getAdminSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  const settings = await getAlertSettings();
  // El envío a todos los coordinadores solo lo maneja el administrador.
  const isAdmin = !!(await getAdminSession());
  const recipients = isAdmin ? await getRecipientPreview().catch(() => []) : [];
  const smtpOk = isSmtpConfigured();
  return (
    <>
      <Topbar title="Configuración" subtitle="Preferencias de notificación de alertas." />
      <div className="content content-wide">
        <div className="settings-stack">
          <AlertSettingsForm
            initialEnabled={settings?.emailEnabled ?? false}
            initialEmail={settings?.coordinatorEmail ?? ""}
            smtpOk={smtpOk}
          />
          {isAdmin && <CoordinatorAlertsForm initialEnabled={settings?.notifyAllCoordinators ?? false} smtpOk={smtpOk} recipients={recipients} />}
        </div>
      </div>
    </>
  );
}
