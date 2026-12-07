import { prisma } from "@/lib/prisma";
import { calcularPanel } from "@/lib/panel";
import { todayStr } from "@/lib/logic";
import { serieMensual, proximosSeguimientos, atencionesRecientes, topConCarrera, carrerasConMasAtenciones } from "@/lib/dashboard-extra";
import { requireScope, getScopeForUser } from "@/lib/scope";
import { rolDe, nombreConRol, type Rol } from "@/lib/roles";
import { PANEL_BLOQUES, type PanelClave } from "@/lib/permisos";
import { buildHref } from "@/lib/nav";
import { Topbar } from "@/components/ui";
import DashboardView from "@/components/DashboardView";
import HrefSelect from "@/components/HrefSelect";
import Link from "next/link";
import TourLauncher from "@/components/TourLauncher";
import DescargaReporte from "@/components/DescargaReporte";

export const dynamic = "force-dynamic";

// Server Component: los datos se leen directamente de la base de datos en el
// servidor con Prisma, sin necesidad de exponer una API REST intermedia.
//
// PANEL INDIVIDUAL: cada coordinador ve SU panel general:
//   · estudiantes y riesgo → los de las carreras que atiende,
//   · atenciones y sus métricas (cerrados, 1er contacto, tiempos, reincidencia, gráficos) → las atenciones donde ÉL es el responsable,
//   · y solo los bloques que el administrador no le haya ocultado (Administración → Permisos de coordinadores).
// El ADMINISTRADOR ve por defecto el panel global y, con el filtro «Coordinador», el panel de cualquier cuenta: el de un coordinador
// tal como lo ve esa persona, o el suyo propio («Mi panel»): el administrador es un coordinador más, atiende todas las carreras y
// su panel cuenta las atenciones donde él figura como responsable.
export default async function DashboardPage({ searchParams }: { searchParams: { vista?: string; coordinador?: string } }) {
  // Opciones del menú lateral: "" (resumen completo) | indicadores | estadisticas
  const vista: "" | "indicadores" | "estadisticas" = searchParams.vista === "indicadores" || searchParams.vista === "estadisticas" ? searchParams.vista : "";
  const scope = await requireScope();

  // Filtro del administrador: ver el panel de un coordinador en específico.
  type Cuenta = { id: string; nombre: string; email: string; rol: Rol };
  let cuentas: Cuenta[] = [];
  let objetivo: Cuenta | null = null;
  if (scope.isAdmin) {
    // Coordinadores Y administradores: cada cuenta habilitada tiene su propio panel.
    cuentas = (await prisma.user.findMany({ where: { habilitado: true }, select: { id: true, nombre: true, email: true, esAdmin: true }, orderBy: { nombre: "asc" } }))
      .map(({ id, nombre, email, esAdmin }) => ({ id, nombre, email, rol: rolDe({ email, esAdmin }) }));
    objetivo = cuentas.find((u) => u.id === searchParams.coordinador) ?? null;
  }
  const esPropio = !!objetivo && objetivo.id === scope.userId; // el administrador mirando su propio panel
  const alcance = objetivo ? await getScopeForUser(objetivo) : scope;
  const individual = !!objetivo || !scope.isAdmin; // panel de una cuenta (propio o consultado por el administrador)
  const dueno = objetivo?.nombre ?? scope.nombre;

  // Mismo cálculo que usan los reportes descargables (lib/panel.ts).
  const { students, propias, k, riesgo, alerts, alertasPorTipo } = await calcularPanel(alcance, individual, dueno);
  const hoy = todayStr();

  // Bloques que el administrador le ocultó a este coordinador.
  const ocultos = new Set<PanelClave>(alcance.permisos.panelOcultos);

  const alertasHref = scope.isAdmin ? "/alertas?vista=riesgo" : "/alertas";

  const globalHref = buildHref("/", { vista });
  // «Mi panel» primero, y después todas las demás cuentas, cada una con su rol: «Kevin Ibarra (coordinador)», «Admin (administrador)».
  const miCuenta = cuentas.find((c) => c.id === scope.userId);
  const otras = cuentas.filter((c) => c.id !== scope.userId);
  const filtro = scope.isAdmin && (
    <HrefSelect
      label="Panel de"
      current={objetivo ? buildHref("/", { vista, coordinador: objetivo.id }) : globalHref}
      options={[
        { label: "Todos (panel global)", href: globalHref },
        ...(miCuenta ? [{ label: `Mi panel · ${nombreConRol(miCuenta.nombre, miCuenta.rol)}`, href: buildHref("/", { vista, coordinador: miCuenta.id }) }] : []),
        ...otras.map((c) => ({ label: nombreConRol(c.nombre, c.rol), href: buildHref("/", { vista, coordinador: c.id }) })),
      ]}
    />
  );

  const subtitulo =
    esPropio ? "Tu panel: todas las carreras y las atenciones que tú atendiste como responsable."
    : objetivo ? `Panel de ${nombreConRol(objetivo.nombre, objetivo.rol)}: ${objetivo.rol === "coordinador" ? "sus estudiantes" : "todos los estudiantes"} y las atenciones que atendió.`
    : !scope.isAdmin ? "Tu panel: tus estudiantes y las atenciones que tú atendiste."
    : vista === "indicadores" ? "Indicadores clave de riesgo y gestión."
    : vista === "estadisticas" ? "Gráficos, alertas prioritarias y estudiantes con más atenciones."
    : "Resumen de indicadores clave y estado general del proceso.";

  return (
    <>
      <Topbar title="Panel general" subtitle={subtitulo} action={<div className="topbar-actions" style={{ alignItems: "center" }}>{filtro}{scope.isAdmin && <DescargaReporte coordinador={objetivo ? objetivo.id : "global"} />}<TourLauncher /></div>} />
      <div className="content">
        {objetivo && (
          <div className="notice notice-ok" style={{ marginTop: 0 }}>
            {esPropio ? <>Estás viendo <b>tu panel</b> ({nombreConRol(objetivo.nombre, objetivo.rol)}): un coordinador más, con todas las carreras y solo las atenciones donde tú eres el responsable.</> : <>Estás viendo el panel de <b>{nombreConRol(objetivo.nombre, objetivo.rol)}</b> ({objetivo.email}) tal como lo ve esa persona
            {alcance.carreras === null ? <> · todas las carreras</> : alcance.carreras.length ? <> · carreras: {alcance.carreras.join(", ")}</> : <> · sin carreras asignadas</>}
            {ocultos.size > 0 && <> · {ocultos.size} bloque{ocultos.size === 1 ? "" : "s"} oculto{ocultos.size === 1 ? "" : "s"} para ella o él: {PANEL_BLOQUES.filter((b) => ocultos.has(b.clave)).map((b) => b.label).join(", ")}</>}.</>}
            {" "}<Link href={globalHref} style={{ fontWeight: 600 }}>Volver al panel global</Link>
          </div>
        )}
        {!scope.isAdmin && ocultos.size > 0 && (
          <div className="notice notice-warn" style={{ marginTop: 0 }}>El administrador ocultó {ocultos.size} bloque{ocultos.size === 1 ? "" : "s"} de tu panel.</div>
        )}

        <DashboardView
          vista={vista}
          individual={individual}
          consultado={!!objetivo && !esPropio}
          ocultos={[...ocultos]}
          k={k}
          riesgo={riesgo}
          totalAlertas={alerts.length}
          alertasPorTipo={alertasPorTipo}
          alertasHref={alertasHref}
          serie={serieMensual(propias, hoy)}
          seguimientos={proximosSeguimientos(propias, students, hoy)}
          recientes={atencionesRecientes(propias, students)}
          top={topConCarrera(k.topEstudiantes, students)}
          carreras={carrerasConMasAtenciones(propias, students)}
        />
      </div>
    </>
  );
}
