import { revalidatePath as revalidatePathNext } from "next/cache";
import { invalidarDatos } from "@/lib/alcance-datos";

/**
 * Igual que `revalidatePath` de Next, pero además vacía la caché de lecturas del panel (lib/alcance-datos.ts),
 * para que después de guardar un cambio las pantallas vuelvan a leer los datos nuevos.
 */
export function revalidatePath(...args: Parameters<typeof revalidatePathNext>) {
  invalidarDatos();
  return revalidatePathNext(...args);
}
