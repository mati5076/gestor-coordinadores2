"use client";
import { useEffect } from "react";
import NotFoundView from "@/components/NotFoundView";

// Si cualquier página falla (base de datos caída, dato inesperado, etc.) se muestra el mismo 404
// en lugar de un error técnico. El detalle queda en la consola del servidor / navegador.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <NotFoundView
      mensaje="No pudimos cargar esta página. Puede ser un problema pasajero: inténtalo de nuevo o vuelve al panel general."
      referencia={error.digest}
      onRetry={reset}
    />
  );
}
