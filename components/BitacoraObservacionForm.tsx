"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { agregarObservacionAction } from "@/app/admin/bitacora/actions";

export default function BitacoraObservacionForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(formData: FormData) {
    setBusy(true);
    setError("");
    try {
      const r = await agregarObservacionAction(formData);
      if (!r.ok) { setError(r.message ?? "No se pudo guardar."); return; }
      setOpen(false);
      router.refresh();
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>+ Agregar observación</button>
      {open && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal-box">
            <div className="modal-head">
              <h2>Agregar observación a la bitácora</h2>
              <button type="button" className="close-x" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="modal-body">
              <form action={handleSubmit}>
                <div className="field">
                  <label>RUT del estudiante (opcional)</label>
                  <input name="rut" placeholder="12.345.678-5" autoComplete="off" />
                </div>
                <div className="field">
                  <label>Observación *</label>
                  <textarea required name="texto" rows={5} maxLength={1500} placeholder="Anota aquí un hecho, acuerdo o proceso que deba quedar registrado." />
                </div>
                {error && <div className="notice notice-err">{error}</div>}
                <div className="form-actions">
                  <div style={{ flex: 1 }} />
                  <button type="button" className="btn" onClick={() => setOpen(false)}>Cancelar</button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
