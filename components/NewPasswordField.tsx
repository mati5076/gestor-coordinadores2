"use client";
import { useState } from "react";
import PasswordInput from "@/components/PasswordInput";
import { MIN_PASSWORD_LENGTH, passwordChecks } from "@/lib/password-policy";

/** Campo de contraseña nueva con la lista de requisitos que se marcan mientras se escribe. */
export default function NewPasswordField({ id, name = "password", autoFocus }: { id?: string; name?: string; autoFocus?: boolean }) {
  const [v, setV] = useState("");
  const checks = passwordChecks(v);
  return (
    <>
      <PasswordInput
        id={id} name={name} required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" autoFocus={autoFocus}
        value={v} onChange={(e) => setV(e.target.value)} aria-describedby={`${id ?? name}-rules`}
      />
      <ul id={`${id ?? name}-rules`} className="pw-rules" aria-live="polite">
        {checks.map((c) => (
          <li key={c.id} className={c.ok ? "ok" : ""}>
            <span aria-hidden="true">{c.ok ? "✓" : "○"}</span> {c.label}
            <span className="sr-only">{c.ok ? " (cumplido)" : " (pendiente)"}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
