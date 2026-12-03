"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteStudent } from "@/app/estudiantes/actions";
import { formatRut } from "@/lib/rut";
import { useDialog } from "@/components/Dialog";

/**
 * Botón "Eliminar" de un estudiante (administrador y coordinadores). Pide confirmación y, al aceptar,
 * borra al estudiante con todo su historial y sus alertas. `redirectTo` sirve para la ficha: al eliminar,
 * se vuelve a la lista en vez de quedarse en una página que ya no existe.
 */
export default function DeleteStudentButton({
  rut, nombre, redirectTo, label = "Eliminar", className = "btn btn-sm btn-danger",
}: { rut: string; nombre: string; redirectTo?: string; label?: string; className?: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const ok = await dialog.confirm({
      tone: "danger",
      title: `¿Eliminar a ${nombre}?`,
      message: <>RUT {formatRut(rut)}.<br />Se borrarán también sus materias, atenciones, derivaciones y todas sus alertas. <b>Esta acción no se puede deshacer.</b></>,
      confirmText: "Eliminar",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await deleteStudent(rut);
      if (!r.ok) { await dialog.alert({ tone: "danger", title: "No se pudo eliminar", message: r.message ?? "No se pudo eliminar al estudiante." }); return; }
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch {
      await dialog.alert({ tone: "danger", title: "No se pudo eliminar", message: "Revisa tu conexión e inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={className} onClick={handleClick} disabled={busy}>
      {busy ? "Eliminando…" : label}
    </button>
  );
}
