"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { restoreStudent } from "@/app/estudiantes/actions";
import { restoreAtencion } from "@/app/atenciones/actions";
import { useDialog } from "@/components/Dialog";

/**
 * Botón «Restaurar» para la vista Eliminados. Revierte la eliminación lógica:
 *  · de un estudiante → vuelve junto con TODAS las atenciones que se eliminaron con él (restoreStudent);
 *  · de una atención eliminada por separado → vuelve solo esa atención (restoreAtencion).
 */
export default function RestoreButton({ kind, id, label, detalle }: { kind: "estudiante" | "atencion"; id: string; label: string; detalle?: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const ok = await dialog.confirm({
      tone: "info",
      title: `¿Restaurar ${kind === "estudiante" ? "a" : "la atención de"} ${label}?`,
      message: kind === "estudiante"
        ? <>Volverá a las listas, al panel y a las alertas, <b>junto con las atenciones que se eliminaron con él</b>.{detalle ? <><br />{detalle}</> : null}</>
        : <>Volverá al historial del estudiante, al panel y a las alertas.</>,
      confirmText: "Restaurar",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = kind === "estudiante" ? await restoreStudent(id) : await restoreAtencion(id);
      if (!r.ok) { await dialog.alert({ tone: "danger", title: "No se pudo restaurar", message: r.message ?? "No se pudo restaurar." }); return; }
      if (kind === "estudiante") {
        const n = (r as { atencionesRestauradas?: number }).atencionesRestauradas ?? 0;
        await dialog.alert({ tone: "success", title: "Estudiante restaurado", message: n > 0 ? `Se restauraron también ${n} atención${n === 1 ? "" : "es"} que se habían eliminado con él.` : "No tenía atenciones eliminadas con él." });
      }
      router.refresh();
    } catch {
      await dialog.alert({ tone: "danger", title: "No se pudo restaurar", message: "Revisa tu conexión e inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className="btn btn-sm btn-primary" onClick={handleClick} disabled={busy}>{busy ? "Restaurando…" : "Restaurar"}</button>;
}
