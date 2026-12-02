import NotFoundView from "@/components/NotFoundView";

// Se muestra cuando la dirección no existe o cuando una página llama a notFound()
// (por ejemplo, la ficha de un estudiante eliminado o de una carrera que no atiendes).
export default function NotFound() {
  return <NotFoundView />;
}
