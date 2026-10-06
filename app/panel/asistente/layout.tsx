import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
// Asistente del panel: administrador y vendedor (el vendedor solo ve lo de sus secciones habilitadas).
export default async function Guardia({ children }: { children: React.ReactNode }) {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador" && rol !== "vendedor") redirect("/panel");
  return children;
}
