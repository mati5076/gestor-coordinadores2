"use client";

// Último recurso: si falla el propio layout (por ejemplo, no hay conexión con la base de datos),
// Next.js reemplaza toda la página. Aquí no existe globals.css, por eso los estilos van en línea.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#F4F4F4", color: "#2B2B2B" }}>
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ maxWidth: 440, textAlign: "center", background: "#fff", border: "1px solid #E6E6E6", borderTop: "4px solid #2F6BFF", borderRadius: 14, padding: "36px 28px", boxShadow: "0 4px 14px rgba(0,0,0,.06)" }}>
            <div style={{ fontSize: 76, fontWeight: 700, color: "#2F6BFF", lineHeight: 1 }}>404</div>
            <h1 style={{ fontSize: 20, margin: "14px 0 6px" }}>Página no encontrada</h1>
            <p style={{ color: "#6B6B6B", fontSize: 14, margin: "0 0 20px" }}>No pudimos cargar esta página. Inténtalo de nuevo en unos segundos.</p>
            <button
              type="button"
              onClick={reset}
              style={{ background: "#2F6BFF", color: "#fff", border: 0, borderRadius: 8, padding: "10px 18px", fontWeight: 600, fontSize: 14, cursor: "pointer" }}
            >
              Intentar de nuevo
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
