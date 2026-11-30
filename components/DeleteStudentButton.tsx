"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteStudent } from "@/app/estudiantes/actions";
import { formatRut } from "@/lib/rut";

/**
 * Botón "Eliminar" de un estudiante (administrador y coordinadores). Pide confirmación y, al aceptar,
 * borra al estudiante con todo su historial y sus alertas. `redirectTo` sirve para la ficha: al eliminar,
 * se vuelve a la lista en vez de quedarse en una página que ya no existe.
 */
export default function DeleteStudentButton({
  rut, nombre, redirectTo, label = "Eliminar", className = "btn btn-sm btn-danger",
}: { rut: string; nombre: string; redirectTo?: string; label?: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const ok = confirm(
      `¿Eliminar a ${nombre} (RUT ${formatRut(rut)})?\n\n` +
      "Se borrarán también sus materias, atenciones, derivaciones y todas sus alertas. Esta acción no se puede deshacer."
    );
    if (!ok) return;
    setBusy(true);
    try {
      const r = await deleteStudent(rut);
      if (!r.ok) { alert(r.message ?? "No se pudo eliminar al estudiante."); return; }
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch {
      alert("No se pudo eliminar al estudiante. Revisa tu conexión e inténtalo de nuevo.");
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
