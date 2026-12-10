"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteStudent } from "@/app/estudiantes/actions";
import { formatRut } from "@/lib/rut";
import { useDialog } from "@/components/Dialog";
import { errorMotivo, MOTIVO_MIN } from "@/lib/validacion";

/** Diálogo de eliminación: el motivo va entre la pregunta y el RUT, y es obligatorio. Lo reutiliza el formulario de edición. */
export function deleteDialogOptions(nombre: string, rut: string) {
  return {
    tone: "danger" as const,
    title: `¿Eliminar a ${nombre}?`,
    reason: { label: "Motivo de eliminación", placeholder: "Ej: El estudiante se retiró de la carrera / registro duplicado…", minLength: MOTIVO_MIN, validate: errorMotivo },
    message: <>RUT {formatRut(rut)}.<br />Saldrá de las listas, del panel y de las alertas, junto con todas sus atenciones. Quedará en <b>Estudiantes → Eliminados</b> y podrás restaurarlo (con sus atenciones) cuando quieras.</>,
    confirmText: "Eliminar",
  };
}

/**
 * Botón "Eliminar" de un estudiante (administrador y coordinadores). Pide confirmación con un motivo obligatorio (queda en la bitácora) y, al aceptar,
 * elimina (de forma lógica, restaurable) al estudiante con todo su historial y sus alertas. `redirectTo` sirve para la ficha: al eliminar,
 * se vuelve a la lista en vez de quedarse en una página que ya no existe.
 */
export default function DeleteStudentButton({
  rut, nombre, redirectTo, label = "Eliminar", className = "btn btn-sm btn-danger",
}: { rut: string; nombre: string; redirectTo?: string; label?: string; className?: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const motivo = await dialog.confirmWithReason(deleteDialogOptions(nombre, rut));
    if (!motivo) return;
    setBusy(true);
    try {
      const r = await deleteStudent(rut, motivo);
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
