import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

// Confirmar/descartar imágenes: admin o quien tenga el permiso de campo productos.imagen.
export default async function Guardia({ children }: { children: React.ReactNode }) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (!(rol === "administrador" || permisos.includes("productos.imagen"))) redirect("/panel");
  return children;
}
