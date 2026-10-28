import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
export default async function SoloAdmin({ children }: { children: React.ReactNode }) {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return children;
}
