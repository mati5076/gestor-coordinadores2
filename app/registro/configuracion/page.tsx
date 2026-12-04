import { Topbar } from "@/components/ui";
import AlertSettingsForm from "@/components/AlertSettingsForm";
import CoordinatorAlertsForm from "@/components/CoordinatorAlertsForm";
import { getAlertSettings, getRecipientPreview } from "@/lib/alert-email";
import { isSmtpConfigured } from "@/lib/mailer";
import { getAdminSession } from "@/lib/session";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  // Configuración ya no existe para los coordinadores: solo la cuenta administradora entra.
  const isAdmin = !!(await getAdminSession());
  if (!isAdmin) redirect("/");
  const settings = await getAlertSettings();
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
