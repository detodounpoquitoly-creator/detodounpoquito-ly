import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { SECCIONES } from "@/lib/secciones";
import { puede } from "@/lib/permisos";
export default async function Panel() {
  const { rol, permisos } = await usuarioActual();
  const primera = SECCIONES.find((s) => puede(rol, permisos, s.k));
  if (primera) redirect(primera.href);
  return <p className="text-muted">Todavía no tenés secciones habilitadas. Pedile acceso al administrador.</p>;
}
