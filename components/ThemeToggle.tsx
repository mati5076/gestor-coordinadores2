"use client";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";

const KEY = "theme";
type Theme = "light" | "dark";

/** Botón de la barra superior: alterna entre modo normal (claro) y modo oscuro. La elección se recuerda en este navegador. */
export default function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* sin almacenamiento: solo dura esta visita */ }
    window.dispatchEvent(new Event("themechange"));
  }

  const dark = theme === "dark";
  return (
    <button type="button" className={className} onClick={toggle} aria-pressed={dark} aria-label={dark ? "Cambiar a modo normal" : "Cambiar a modo oscuro"} title={dark ? "Modo normal" : "Modo oscuro"}>
      <Icon name={dark ? "sun" : "moon"} size={20} />
    </button>
  );
}
