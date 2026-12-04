import { NextRequest, NextResponse } from "next/server";
import { sendRiskAlertEmail, sendRiskAlertsToCoordinators } from "@/lib/alert-email";

// Permite enviar los avisos aunque nadie tenga la app abierta: programa un cron
// (Vercel Cron, cron-job.org, etc.) que haga GET con  Authorization: Bearer <CRON_SECRET>.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Correo único de Configuración + (si está activado) un correo por coordinador con las alertas de sus carreras.
  const coordinador = await sendRiskAlertEmail();
  const todos = await sendRiskAlertsToCoordinators();
  return NextResponse.json({ ...coordinador, coordinadores: todos });
}
