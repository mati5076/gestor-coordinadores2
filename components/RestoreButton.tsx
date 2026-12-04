"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { restoreStudent } from "@/app/estudiantes/actions";
import { useDialog } from "@/components/Dialog";

/**
 * Botón «Restaurar» para la vista Estudiantes → Eliminados. Revierte la eliminación lógica de un estudiante:
 * vuelve junto con TODAS las atenciones que se eliminaron con él (restoreStudent).
 * (La antigua vista «Atenciones → Eliminadas» se quitó.)
 */
export default function RestoreButton({ kind = "estudiante", id, label, detalle }: { kind?: "estudiante"; id: string; label: string; detalle?: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const ok = await dialog.confirm({
      tone: "info",
      title: `¿Restaurar a ${label}?`,
      message: <>Volverá a las listas, al panel y a las alertas, <b>junto con las atenciones que se eliminaron con él</b>.{detalle ? <><br />{detalle}</> : null}</>,
      confirmText: "Restaurar",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await restoreStudent(id);
      if (!r.ok) { await dialog.alert({ tone: "danger", title: "No se pudo restaurar", message: r.message ?? "No se pudo restaurar." }); return; }
      const n = (r as { atencionesRestauradas?: number }).atencionesRestauradas ?? 0;
      await dialog.alert({ tone: "success", title: "Estudiante restaurado", message: n > 0 ? `Se restauraron también ${n} atención${n === 1 ? "" : "es"} que se habían eliminado con él.` : "No tenía atenciones eliminadas con él." });
      router.refresh();
    } catch {
      await dialog.alert({ tone: "danger", title: "No se pudo restaurar", message: "Revisa tu conexión e inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className="btn btn-sm btn-primary" onClick={handleClick} disabled={busy}>{busy ? "Restaurando…" : "Restaurar"}</button>;
}
