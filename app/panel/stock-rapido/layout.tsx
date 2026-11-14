import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export default async function Guardia({ children }: { children: React.ReactNode }) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (!(rol === "administrador" || permisos.includes("productos.stock"))) redirect("/panel");
  return children;
}
