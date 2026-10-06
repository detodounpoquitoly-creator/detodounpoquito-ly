import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
// Agente del administrador: solo rol administrador.
export default async function Guardia({ children }: { children: React.ReactNode }) {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");
  return children;
}
