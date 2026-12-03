"use client";
import { useState } from "react";
import { createStudent, updateStudent, deleteStudent } from "@/app/estudiantes/actions";
import { useRouter, usePathname } from "next/navigation";
import { MODALIDADES, ASISTENCIA_CRITICA } from "@/lib/logic";
import { formatRut } from "@/lib/rut";
import { useDialog } from "@/components/Dialog";

export type MateriaFormData = {
  id?: string;
  nombre: string;
  modalidad?: string | null;
  asistenciaMinima?: number | null;
  asistencia: number;
  rendimiento: string;
  evaluacionesPerdidas: number;
};

type Student = {
  rut: string; nombre: string; matricula: string; carrera: string; email?: string | null; telefono?: string | null;
  riesgoManual: string | null; abandono: boolean; materias: MateriaFormData[];
};

// Estado de cada tarjeta de materia en el formulario (todo como texto, igual que los inputs).
type MateriaForm = {
  key: string; id?: string; nombre: string; modalidad: string; asistenciaMinima: string;
  asistencia: string; rendimiento: string; evaluacionesPerdidas: string;
};

let seq = 0;
const nuevaKey = () => `m${Date.now().toString(36)}${seq++}`;

const vacia = (): MateriaForm => ({ key: nuevaKey(), nombre: "", modalidad: "", asistenciaMinima: "", asistencia: "100", rendimiento: "medio", evaluacionesPerdidas: "0" });
const desde = (m: MateriaFormData): MateriaForm => ({
  key: nuevaKey(), id: m.id, nombre: m.nombre, modalidad: m.modalidad ?? "",
  asistenciaMinima: m.modalidad === "otra" && m.asistenciaMinima != null ? String(m.asistenciaMinima) : "",
  asistencia: String(m.asistencia), rendimiento: m.rendimiento, evaluacionesPerdidas: String(m.evaluacionesPerdidas),
});

export default function StudentFormModal({ existing, carreras, trigger }: { existing?: Student; carreras: string[]; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const dialog = useDialog();
  const isEdit = !!existing;
  const [materias, setMaterias] = useState<MateriaForm[]>(() => (existing ? existing.materias.map(desde) : [vacia()]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // La carrera actual del estudiante siempre aparece, aunque ya no esté en la lista que puede asignar este usuario.
  const opcionesCarrera = existing && !carreras.includes(existing.carrera) ? [existing.carrera, ...carreras] : carreras;

  function abrir() {
    setMaterias(existing ? existing.materias.map(desde) : [vacia()]);
    setError("");
    setOpen(true);
  }
  const cerrar = () => setOpen(false);

  const cambiar = (key: string, patch: Partial<MateriaForm>) => setMaterias((ms) => ms.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  const quitar = (key: string) => setMaterias((ms) => ms.filter((m) => m.key !== key));
  const agregar = () => setMaterias((ms) => [...ms, vacia()]);

  async function handleSubmit(formData: FormData) {
    setBusy(true);
    setError("");
    try {
      const payload = materias.map(({ key: _k, ...m }) => m);
      formData.set("materias", JSON.stringify(payload));
      const r = isEdit ? await updateStudent(existing!.rut, formData) : await createStudent(formData);
      if (!r.ok) { setError(r.message ?? "No se pudo guardar."); return; }
      setOpen(false);
      // Si se corrigió el RUT estando en la ficha, la dirección de la ficha cambia: se abre la nueva.
      if (isEdit && r.rut && r.rut !== existing!.rut && pathname === `/estudiantes/${existing!.rut}`) router.replace(`/estudiantes/${r.rut}`);
      else router.refresh();
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!existing) return;
    const ok = await dialog.confirm({
      tone: "danger",
      title: `¿Eliminar a ${existing.nombre}?`,
      message: <>RUT {formatRut(existing.rut)}.<br />Se borrarán también sus materias, atenciones, derivaciones y todas sus alertas. <b>Esta acción no se puede deshacer.</b></>,
      confirmText: "Eliminar",
    });
    if (!ok) return;
    try {
      const r = await deleteStudent(existing.rut);
      if (!r.ok) { setError(r.message ?? "No se pudo eliminar."); return; }
    } catch {
      setError("No se pudo eliminar. Revisa tu conexión e inténtalo de nuevo.");
      return;
    }
    setOpen(false);
    router.push("/estudiantes");
    router.refresh();
  }

  return (
    <>
      <span onClick={abrir}>{trigger ?? <button className="btn btn-primary">+ Agregar estudiante</button>}</span>
      {open && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && cerrar()}>
          <div className="modal-box">
            <div className="modal-head">
              <h2>{isEdit ? "Editar estudiante" : "Agregar estudiante"}</h2>
              <button className="close-x" onClick={cerrar}>✕</button>
            </div>
            <div className="modal-body">
              <form action={handleSubmit}>
                <div className="field-row">
                  <div className="field"><label>Nombre completo *</label><input required name="nombre" defaultValue={existing?.nombre} /></div>
                  <div className="field">
                    <label>RUT *</label>
                    <input required name="rut" placeholder="12.345.678-5" autoComplete="off" defaultValue={existing ? formatRut(existing.rut) : ""} />
                  </div>
                </div>
                <div className="field"><label>Matrícula / ID *</label><input required name="matricula" defaultValue={existing?.matricula} /></div>
                <div className="field">
                  <label>Carrera *</label>
                  <select required name="carrera" defaultValue={existing?.carrera ?? ""}>
                    <option value="">{opcionesCarrera.length ? "Selecciona una carrera" : "No hay carreras disponibles"}</option>
                    {opcionesCarrera.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {opcionesCarrera.length === 0 && (
                    <span className="muted" style={{ fontSize: 12 }}>Las carreras las configura el administrador (Administración → Carreras) y se asignan a cada coordinador.</span>
                  )}
                </div>
                <div className="field-row">
                  <div className="field"><label>Email</label><input type="email" name="email" defaultValue={existing?.email ?? ""} /></div>
                  <div className="field"><label>Teléfono</label><input name="telefono" defaultValue={existing?.telefono ?? ""} /></div>
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "4px 0 8px" }}>
                  <div style={{ fontFamily: "Lexend", fontWeight: 600, fontSize: 14 }}>Materias ({materias.length})</div>
                  <button type="button" className="btn btn-sm" onClick={agregar}>+ Agregar materia</button>
                </div>
                {materias.length === 0 && (
                  <p className="muted" style={{ fontSize: 12.5, margin: "0 0 14px" }}>
                    Sin materias. Agrégalas con el botón de arriba: cada una lleva su propia asistencia, rendimiento y evaluaciones.
                  </p>
                )}
                {materias.map((m, i) => (
                  <MateriaCard key={m.key} index={i} m={m} onChange={(p) => cambiar(m.key, p)} onRemove={() => quitar(m.key)} />
                ))}
                {materias.length >= 3 && (
                  <div style={{ marginBottom: 14 }}>
                    <button type="button" className="btn btn-sm" onClick={agregar}>+ Agregar otra materia</button>
                  </div>
                )}

                <div className="field">
                  <label>Nivel de riesgo</label>
                  <select name="riesgoManual" defaultValue={existing?.riesgoManual ?? ""}>
                    <option value="">Calcular automáticamente (según todas sus materias)</option>
                    <option value="verde">🟢 Sin riesgo</option>
                    <option value="amarillo">🟡 Riesgo medio</option>
                    <option value="rojo">🔴 Riesgo alto</option>
                  </select>
                </div>
                <div className="check-row">
                  <input type="checkbox" id="abandonoChk" name="abandono" defaultChecked={existing?.abandono} />
                  <label htmlFor="abandonoChk">Estudiante marcado como abandono</label>
                </div>
                {error && <div className="notice notice-err">{error}</div>}
                <div className="form-actions">
                  {isEdit && <button type="button" className="btn btn-danger" onClick={handleDelete}>Eliminar estudiante</button>}
                  <div style={{ flex: 1 }} />
                  <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
                  <button type="submit" className="btn btn-primary" disabled={busy || opcionesCarrera.length === 0}>
                    {busy ? "Guardando…" : isEdit ? "Guardar cambios" : "Agregar estudiante"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function MateriaCard({ index, m, onChange, onRemove }: { index: number; m: MateriaForm; onChange: (p: Partial<MateriaForm>) => void; onRemove: () => void }) {
  // Tipo de materia: define con cuánta asistencia se aprueba (online = sin asistencia).
  const preset = MODALIDADES.find((x) => x.value === m.modalidad);
  const esOnline = m.modalidad === "online";
  const esOtra = m.modalidad === "otra";
  const minMostrado = esOtra ? m.asistenciaMinima : preset?.min != null ? String(preset.min) : m.modalidad === "" ? String(ASISTENCIA_CRITICA) : "";

  return (
    <div className="materia-card">
      <div className="materia-head">
        <span>Materia {index + 1}</span>
        <button type="button" className="btn btn-sm btn-danger" onClick={onRemove} aria-label={`Quitar materia ${index + 1}`}>Quitar</button>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Nombre de la materia *</label>
          <input required value={m.nombre} onChange={(e) => onChange({ nombre: e.target.value })} placeholder="Ej: Cálculo II – Sección A" />
        </div>
        <div className="field">
          <label>Tipo de materia</label>
          <select value={m.modalidad} onChange={(e) => onChange({ modalidad: e.target.value })}>
            <option value="">Sin definir (mínimo {ASISTENCIA_CRITICA}%)</option>
            {MODALIDADES.map((x) => <option key={x.value} value={x.value}>{x.label}{x.value !== "otra" ? ` — ${x.min === null ? "sin asistencia" : x.min + "%"}` : ""}</option>)}
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Asistencia mínima para aprobar (%)</label>
          <input
            type="number" min={0} max={100} step="0.1"
            value={esOnline ? "" : minMostrado}
            onChange={(e) => onChange({ asistenciaMinima: e.target.value })}
            disabled={!esOtra}
            placeholder={esOnline ? "No aplica (online)" : esOtra ? "Ej: 80" : ""}
          />
        </div>
        <div className="field">
          <label>Asistencia (%)</label>
          <input type="number" min={0} max={100} step="0.1" value={esOnline ? "" : m.asistencia} onChange={(e) => onChange({ asistencia: e.target.value })} disabled={esOnline} placeholder={esOnline ? "No aplica" : ""} />
        </div>
      </div>
      {esOnline && <p className="muted" style={{ fontSize: 12, margin: "-4px 0 12px" }}>Las materias online no llevan asistencia: se evalúan solo por rendimiento y evaluaciones no rendidas.</p>}
      <div className="field-row">
        <div className="field">
          <label>Rendimiento académico</label>
          <select value={m.rendimiento} onChange={(e) => onChange({ rendimiento: e.target.value })}>
            <option value="alto">Alto</option><option value="medio">Medio</option><option value="bajo">Bajo</option>
          </select>
        </div>
        <div className="field">
          <label>Evaluaciones no rendidas</label>
          <input type="number" min={0} value={m.evaluacionesPerdidas} onChange={(e) => onChange({ evaluacionesPerdidas: e.target.value })} />
        </div>
      </div>
    </div>
  );
}
