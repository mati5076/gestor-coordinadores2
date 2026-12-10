import * as React from "react";

/**
 * `cache` de React: la función se ejecuta una sola vez por petición con los mismos argumentos (layout y página comparten el resultado).
 * Donde React no lo ofrece (scripts, algunas rutas) la función se usa tal cual.
 */
export const porPeticion: <F extends (...args: any[]) => any>(fn: F) => F =
  (React as any).cache ?? ((fn: any) => fn);
