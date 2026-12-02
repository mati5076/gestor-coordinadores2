"use client";

/** Botón del Panel general para volver a ver el tour guiado (lo escucha components/GuidedTour.tsx). */
export default function TourLauncher({ className = "btn btn-outline-primary" }: { className?: string }) {
  return (
    <button type="button" className={className} data-tour="tour-launcher" onClick={() => window.dispatchEvent(new CustomEvent("tour:start"))}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" />
      </svg>
      Ver tour guiado
    </button>
  );
}
