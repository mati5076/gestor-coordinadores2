"use client";
import { useState } from "react";
import { createAtencion, updateAtencion, deleteAtencion } from "@/app/atenciones/actions";
import { useRouter } from "next/navigation";
import { TIPOS_ATENCION, AtencionDTO, CoordinadorOpt, coordinadoresDeCarrera } from "@/lib/logic";
import { formatRut, rutMatchesQuery } from "@/lib/rut";
import AtencionTimer, { TimerStatus, clearAtencionTimer } from "./AtencionTimer";

type StudentOpt = { rut: string; nombre: string; matricula: string; carrera: string };

export default function AtencionFormModal({
  students, coordinadores, sessionNombre, isAdmin, existing, presetStudentRut, trigger,
}: { students: StudentOpt[]; coordinadores: CoordinadorOpt[]; sessionNombre: string; isAdmin: boolean; existing?: AtencionDTO; presetStudentRut?: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const isEdit = !!existing;
  // Nueva atención: la duración sale del cronómetro. Edición: se mantiene el campo manual.
  const [manual, setManual] = useState(false);
  const [timerMin, setTimerMin] = useState(0);
  const [timerStatus, setTimerStatus] = useState<TimerStatus>("idle");
  const useTimer = !isEdit && !manual;
  const canSubmit = !useTimer || timerStatus === "stopped";
  const [error, setError] = useState("");

  // El responsable es una lista desplegable con los coordinadores que atienden la carrera del estudiante elegido.
  const [studentRut, setStudentRut] = useState(existing?.studentRut ?? presetStudentRut ?? "");
  const [resp, setResp] = useState(existing?.responsable ?? "");
  const carrera = students.find((s) => s.rut === studentRut)?.carrera;
  // Buscador del selector de estudiante: por RUT (con o sin puntos y guion), nombre o matrícula.
  const [filtro, setFiltro] = useState("");
  const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = sinTildes(filtro.trim());
  const visibles = !q ? students : students.filter((s) => s.rut === studentRut || rutMatchesQuery(s.rut, q) || sinTildes(`${s.nombre} ${s.matricula}`).includes(q));
  const eligibles = coordinadoresDeCarrera(coordinadores, carrera);
  // Una atención antigua puede tener un responsable escrito a mano que ya no está en la lista: se conserva como opción.
  const opciones = existing?.responsable && !eligibles.includes(existing.responsable) ? [existing.responsable, ...eligibles] : eligibles;
  // Al crear, si no se eligió a nadie, queda seleccionado quien tiene la sesión abierta (si atiende esa carrera).
  const respValue = opciones.includes(resp) ? resp : !existing && eligibles.includes(sessionNombre) ? sessionNombre : "";

  // Un coordinador no elige responsable: al crear es siempre quien tiene la sesión iniciada;
  // al editar se conserva el responsable que la atención ya tenía. Solo el administrador puede elegir.
  const responsableFijo = existing?.responsable ?? sessionNombre;

  function abrir() { setError(""); setFiltro(""); setOpen(true); }

  async function handleSubmit(formData: FormData) {
    setError("");
    try {
      const r = isEdit ? await updateAtencion(existing!.id, formData) : await createAtencion(formData);
      if (!r.ok) { setError(r.message ?? "No se pudo guardar."); return; }
      if (!isEdit) clearAtencionTimer();
      setOpen(false);
      router.refresh();
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
    }
  }
  async function handleDelete() {
    if (!existing || !confirm("¿Eliminar esta atención?")) return;
    const r = await deleteAtencion(existing.id);
    if (!r.ok) { setError(r.message ?? "No se pudo eliminar."); return; }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <span onClick={abrir}>{trigger ?? <button className="btn btn-primary">+ Nueva atención</button>}</span>
      {open && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal-box">
            <div className="modal-head">
              <h2>{isEdit ? "Editar atención" : "Registrar atención"}</h2>
              <button className="close-x" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="modal-body">
              <form action={handleSubmit}>
                <div className="field">
                  <label>Estudiante *</label>
                  {!existing && !presetStudentRut && students.length > 1 && (
                    <input type="search" placeholder="Buscar por RUT, nombre o matrícula…" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ marginBottom: 6 }} aria-label="Buscar estudiante" />
                  )}
                  <select required name="studentRut" value={studentRut} onChange={(e) => setStudentRut(e.target.value)}>
                    {!existing && !presetStudentRut && <option value="">{q && visibles.length === 0 ? "Sin resultados" : "Selecciona un estudiante"}</option>}
                    {visibles.map((s) => <option key={s.rut} value={s.rut}>{s.nombre} — {formatRut(s.rut)}</option>)}
                  </select>
                </div>
                <div className="field-row">
                  <div className="field"><label>Fecha *</label><input required type="date" name="fecha" defaultValue={existing?.fecha ?? new Date().toISOString().slice(0, 10)} /></div>
                  <div className="field">
                    <label>Responsable *</label>
                    {isAdmin ? (
                      <select required name="responsable" value={respValue} onChange={(e) => setResp(e.target.value)} disabled={!studentRut}>
                        <option value="">{!studentRut ? "Primero elige al estudiante" : "Selecciona al coordinador"}</option>
                        {opciones.map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    ) : (
                      <input name="responsable" value={responsableFijo} readOnly aria-readonly="true" style={{ background: "#f3f3f3", cursor: "not-allowed" }} title="El responsable es el coordinador con la sesión iniciada" />
                    )}
                  </div>
                </div>
                <div className="field">
                  <label>Tipo de atención *</label>
                  <select required name="tipo" defaultValue={existing?.tipo ?? TIPOS_ATENCION[0]}>
                    {TIPOS_ATENCION.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                {useTimer ? (
                  <div className="field">
                    <label>Duración *</label>
                    <AtencionTimer onChange={(m, s) => { setTimerMin(m); setTimerStatus(s); }} />
                    <input type="hidden" name="duracionMin" value={timerMin} />
                    <button type="button" className="timer-link" style={{ alignSelf: "flex-start" }} onClick={() => setManual(true)}>
                      Ingresar duración manualmente
                    </button>
                  </div>
                ) : (
                  <div className="field">
                    <label>Duración (min) *</label>
                    <input required type="number" min={1} name="duracionMin" defaultValue={existing?.duracionMin ?? 30} />
                    {!isEdit && <button type="button" className="timer-link" style={{ alignSelf: "flex-start" }} onClick={() => setManual(false)}>Usar cronómetro</button>}
                  </div>
                )}
                <div className="field"><label>Tema específico *</label><input required name="tema" defaultValue={existing?.tema} placeholder="Ej: Bajo rendimiento en Cálculo II" /></div>
                <div className="field"><label>Observaciones</label><textarea name="observaciones" defaultValue={existing?.observaciones ?? ""} /></div>
                <div className="field"><label>Acuerdos</label><textarea name="acuerdos" defaultValue={existing?.acuerdos ?? ""} /></div>
                <div className="field-row">
                  <div className="field">
                    <label>Estado del caso *</label>
                    <select required name="estado" defaultValue={existing?.estado ?? "abierto"}>
                      <option value="abierto">Abierto</option><option value="seguimiento">En seguimiento</option><option value="cerrado">Cerrado</option>
                    </select>
                  </div>
                  <div className="field"><label>Seguimiento comprometido</label><input type="date" name="fechaSeguimientoComprometido" defaultValue={existing?.fechaSeguimientoComprometido ?? ""} /></div>
                </div>
                <div className="check-row">
                  <input type="checkbox" id="pcChk" name="resueltoPrimerContacto" defaultChecked={existing?.resueltoPrimerContacto} />
                  <label htmlFor="pcChk">Se resolvió en el primer contacto</label>
                </div>
                {existing?.fechaSeguimientoComprometido && (
                  <div className="check-row">
                    <input type="checkbox" id="scChk" name="seguimientoCumplido" defaultChecked={!!existing?.seguimientoCumplido} />
                    <label htmlFor="scChk">El seguimiento comprometido se cumplió</label>
                  </div>
                )}
                {error && <div className="notice notice-err">{error}</div>}
                <div className="form-actions">
                  {isEdit && <button type="button" className="btn btn-danger" onClick={handleDelete}>Eliminar</button>}
                  <div style={{ flex: 1 }} />
                  <button type="button" className="btn" onClick={() => setOpen(false)}>Cancelar</button>
                  <button type="submit" className="btn btn-primary" disabled={!canSubmit} title={canSubmit ? undefined : "Detén el cronómetro para registrar"}>{isEdit ? "Guardar cambios" : "Registrar atención"}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
