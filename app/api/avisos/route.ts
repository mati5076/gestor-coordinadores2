import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getScopeForUser } from "@/lib/scope";
import { getHighRiskStudents } from "@/lib/risk-alerts";
import { getUltimasModificacionesDeCoordinadores } from "@/lib/auditoria";

export const dynamic = "force-dynamic";

/**
 * Avisos emergentes (estudiantes en riesgo para coordinadores · bitácora de auditoría para administradores).
 * Antes los calculaba el layout en CADA página y la bloqueaba hasta terminar; ahora la página se entrega primero
 * y el navegador pide los avisos después (ver components/AppShell.tsx), sin frenar el tiempo de carga.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ riskyStudents: [], auditAlerts: [] }, { status: 401 });
  const scope = await getScopeForUser({ id: session.sub, email: session.email, nombre: session.nombre });
  const [riskyStudents, auditAlerts] = await Promise.all([
    !scope.isAdmin ? getHighRiskStudents(scope) : Promise.resolve([]),
    scope.isAdmin ? getUltimasModificacionesDeCoordinadores(20) : Promise.resolve([]),
  ]);
  return NextResponse.json({ riskyStudents, auditAlerts }, { headers: { "Cache-Control": "private, no-store" } });
}
