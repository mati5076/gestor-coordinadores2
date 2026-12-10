"use client";
import { useRef, useState } from "react";
import { createAtencion, updateAtencion, deleteAtencion } from "@/app/atenciones/actions";
import { useRouter } from "next/navigation";
import { TIPOS_ATENCION, AtencionDTO, CoordinadorOpt, coordinadoresDeCarrera, etiquetaResponsable } from "@/lib/logic";
import StudentPicker, { type StudentOpt } from "@/components/StudentPicker";
import { useDialog } from "@/components/Dialog";
import { fmtDuracion, fmtSegundos, msToMinutes, segToHHMMSS } from "@/lib/duration";

export default function AtencionFormModal({
  students, coordinadores, sessionNombre, isAdmin, existing, presetStudentRut, trigger, canDelete = true,
}: { students: StudentOpt[]; coordinadores: CoordinadorOpt[]; sessionNombre: string; isAdmin: boolean; existing?: AtencionDTO; presetStudentRut?: string; trigger?: React.ReactNode; /** Permiso «eliminar» (el servidor lo vuelve a validar). */ canDelete?: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const dialog = useDialog();
  const isEdit = !!existing;
  // Cronómetro invisible: arranca al abrir "Nueva atención" y se detiene al presionar "Registrar atención".
  // Al editar una atención existente no hay cronómetro: se corrige la duración a mano.
  const inicioRef = useRef<number | null>(null);
  const finRef = useRef<number | null>(null);
  const [error, setError] = useState("");
  const primerContactoRef = useRef<HTMLInputElement>(null);

  // El responsable es una lista desplegable con los coordinadores que atienden la carrera del estudiante elegido.
  const [studentRut, setStudentRut] = useState(existing?.studentRut ?? presetStudentRut ?? "");
  const [resp, setResp] = useState(existing?.responsable ?? "");
  const carrera = students.find((s) => s.rut === studentRut)?.carrera;
  const eligibles = coordinadoresDeCarrera(coordinadores, carrera);
  // Una atención antigua puede tener un responsable escrito a mano que ya no está en la lista: se conserva como opción.
  const opciones = existing?.responsable && !eligibles.includes(existing.responsable) ? [existing.responsable, ...eligibles] : eligibles;
  // Al crear, si no se eligió a nadie, queda seleccionado quien tiene la sesión abierta (si atiende esa carrera).
  const respValue = opciones.includes(resp) ? resp : !existing && eligibles.includes(sessionNombre) ? sessionNombre : "";

  // Un coordinador no elige responsable: al crear es siempre quien tiene la sesión iniciada;
  // al editar se conserva el responsable que la atención ya tenía. Solo el administrador puede elegir.
  const responsableFijo = existing?.responsable ?? sessionNombre;

  function abrir() {
    setError("");
    finRef.current = null;
    inicioRef.current = isEdit ? null : Date.now(); // aquí parte el tiempo de la atención
    if (!isEdit && !presetStudentRut) setStudentRut(""); // una atención nueva empieza sin estudiante elegido
    setOpen(true);
  }
  function cerrar() {
    inicioRef.current = null;
    finRef.current = null;
    setOpen(false);
  }

  async function handleSubmit(formData: FormData) {
    setError("");
    if (!studentRut) { setError("Selecciona al estudiante."); return; }
    // Aquí se detiene el cronómetro (la primera vez que se presiona el botón; si hay un error y se reintenta, no vuelve a correr).
    let duracionMs = 0;
    if (!isEdit) {
      finRef.current ??= Date.now();
      duracionMs = Math.max(0, finRef.current - (inicioRef.current ?? finRef.current));
      // Valor exacto del cronómetro, en segundos: el servidor lo guarda como hora (HH:MM:SS, tipo `time`) en la base
      // (y si el caso nace cerrado, queda congelado como tiempo de cierre).
      formData.set("duracionSeg", String(Math.round(duracionMs / 1000)));
    }
    try {
      const r = isEdit ? await updateAtencion(existing!.id, formData) : await createAtencion(formData);
      if (!r.ok) { setError(r.message ?? "No se pudo guardar."); return; }
      cerrar();
      router.refresh();
      if (!isEdit) {
        // Aviso emergente con lo que duró la atención (no se espera a que lo cierren para terminar de guardar).
        void dialog.alert({
          tone: "success",
          title: "Atención registrada",
          highlightLabel: "Duración de la atención",
          highlight: fmtDuracion(duracionMs),
          message: <>Se guardó como <b>{segToHHMMSS(Math.round(duracionMs / 1000))}</b> (hh:mm:ss) en el historial del estudiante.</>,
          confirmText: "Entendido",
        });
      }
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
    }
  }
  async function handleDelete() {
    if (!existing) return;
    const ok = await dialog.confirm({
      tone: "danger", title: "¿Eliminar esta atención?",
      message: <>«{existing.tema}» saldrá del historial del estudiante, del panel y de las alertas. Esta acción queda registrada en la bitácora del administrador.</>,
      confirmText: "Eliminar",
    });
    if (!ok) return;
    const r = await deleteAtencion(existing.id);
    if (!r.ok) { setError(r.message ?? "No se pudo eliminar."); return; }
    cerrar();
    router.refresh();
  }

  return (
    <>
      <span onClick={abrir}>{trigger ?? <button className="btn btn-primary">+ Nueva atención</button>}</span>
      {open && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && cerrar()}>
          <div className="modal-box">
            <div className="modal-head">
              <h2>{isEdit ? "Editar atención" : "Registrar atención"}</h2>
              <button type="button" className="close-x" onClick={cerrar} aria-label="Cerrar">✕</button>
            </div>
            <div className="modal-body">
              <form action={handleSubmit}>
                <div className="field">
                  <label>Estudiante *</label>
                  <StudentPicker students={students} value={studentRut} onChange={setStudentRut} disabled={!!existing || !!presetStudentRut} />
                </div>
                <div className="field-row">
                  <div className="field"><label>Fecha *</label><input required type="date" name="fecha" defaultValue={existing?.fecha ?? new Date().toISOString().slice(0, 10)} /></div>
                  <div className="field">
                    <label>Responsable *</label>
                    {isAdmin ? (
                      <select required name="responsable" value={respValue} onChange={(e) => setResp(e.target.value)} disabled={!studentRut}>
                        <option value="">{!studentRut ? "Primero elige al estudiante" : "Selecciona al coordinador"}</option>
                        {opciones.map((n) => <option key={n} value={n}>{etiquetaResponsable(coordinadores, n)}</option>)}
                      </select>
                    ) : (
                      <input name="responsable" value={responsableFijo} readOnly aria-readonly="true" style={{ background: "var(--hover)", cursor: "not-allowed" }} title="El responsable es el coordinador con la sesión iniciada" />
                    )}
                  </div>
                </div>
                <div className="field">
                  <label>Tipo de atención *</label>
                  <select required name="tipo" defaultValue={existing?.tipo ?? TIPOS_ATENCION[0]}>
                    {TIPOS_ATENCION.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                {isEdit && existing?.estado === "cerrado" && existing.tiempoCierreSeg != null && (
                  <div className="notice notice-ok" style={{ margin: "0 0 12px" }}>
                    ⏱ Tiempo registrado al cerrar el caso: <b>{fmtSegundos(existing.tiempoCierreSeg)}</b> <span className="muted">(valor congelado: no cambia al editar)</span>
                  </div>
                )}
                {isEdit && (
                  <div className="field">
                    <label>Duración (hh:mm:ss) *</label>
                    <input required type="time" step={1} name="duracion" defaultValue={existing?.duracion ?? segToHHMMSS((existing?.duracionMin ?? 30) * 60)} />
                  </div>
                )}
                <div className="field"><label>Tema específico *</label><input required name="tema" defaultValue={existing?.tema} placeholder="Ej: Bajo rendimiento en Cálculo II" /></div>
                <div className="field"><label>Observaciones</label><textarea name="observaciones" defaultValue={existing?.observaciones ?? ""} /></div>
                <div className="field"><label>Acuerdos</label><textarea name="acuerdos" defaultValue={existing?.acuerdos ?? ""} /></div>
                <div className="field-row">
                  <div className="field">
                    <label>Estado del caso *</label>
                    <select
                      required
                      name="estado"
                      defaultValue={existing?.estado ?? "abierto"}
                      onChange={(e) => {
                        // En una atención nueva, cerrar el caso marca «resuelto en el primer contacto» (se puede desmarcar a mano).
                        if (!isEdit && primerContactoRef.current) primerContactoRef.current.checked = e.target.value === "cerrado";
                      }}
                    >
                      <option value="abierto">Abierto</option><option value="seguimiento">En seguimiento</option><option value="cerrado">Cerrado</option>
                    </select>
                  </div>
                  <div className="field"><label>Seguimiento comprometido</label><input type="date" name="fechaSeguimientoComprometido" defaultValue={existing?.fechaSeguimientoComprometido ?? ""} /></div>
                </div>
                <div className="check-row">
                  <input ref={primerContactoRef} type="checkbox" id="pcChk" name="resueltoPrimerContacto" defaultChecked={existing?.resueltoPrimerContacto} />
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
                  {isEdit && canDelete && <button type="button" className="btn btn-danger" onClick={handleDelete}>Eliminar</button>}
                  <div style={{ flex: 1 }} />
                  <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
                  <button type="submit" className="btn btn-primary">{isEdit ? "Guardar cambios" : "Registrar atención"}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
