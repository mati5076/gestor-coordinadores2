import Link from "next/link";

/**
 * Pantalla 404 de la app. Se usa para rutas que no existen (app/not-found.tsx) y también
 * cuando una página falla por un error (app/error.tsx), para que la persona nunca vea una
 * pantalla en blanco o un mensaje técnico.
 */
export default function NotFoundView({
  mensaje = "La página que buscas no existe, cambió de lugar o no tienes acceso a ella.",
  referencia,
  onRetry,
}: {
  mensaje?: string;
  /** Código corto del error (solo para que el administrador pueda buscarlo en los registros). */
  referencia?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="nf-wrap" role="alert">
      <div className="nf-card">
        <div className="nf-code" aria-hidden="true">
          <span>4</span>
          <span className="nf-zero">
            <svg viewBox="0 0 64 64" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
              <circle cx="28" cy="28" r="17" />
              <path d="m41 41 14 14" />
            </svg>
          </span>
          <span>4</span>
        </div>
        <h1 className="nf-title">404 · Página no encontrada</h1>
        <p className="nf-text">{mensaje}</p>
        <div className="nf-actions">
          {onRetry && (
            <button type="button" className="btn" onClick={onRetry}>
              ↻ Intentar de nuevo
            </button>
          )}
          <Link href="/" className="btn btn-primary">
            Ir al panel general
          </Link>
        </div>
        <p className="nf-links muted">
          O ve directo a <Link href="/estudiantes">Estudiantes</Link> · <Link href="/atenciones">Atenciones</Link> · <Link href="/alertas">Alertas</Link>
        </p>
        {referencia && <p className="nf-ref muted">Código de referencia: {referencia}</p>}
      </div>
    </div>
  );
}
