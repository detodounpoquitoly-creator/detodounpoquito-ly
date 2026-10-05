import { redirect } from "next/navigation";
import { usuarioActual, type Rol } from "@/lib/supabase/server";
import type { Seccion } from "@/lib/secciones";

export const puede = (rol: Rol | null, permisos: string[], k: Seccion) =>
  rol === "administrador" || (rol === "vendedor" && permisos.includes(k));

// Se usa en el layout de cada sección: si no tiene el permiso, vuelve al panel.
export async function guardia(k: Seccion) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (!puede(rol, permisos, k)) redirect("/panel");
}
