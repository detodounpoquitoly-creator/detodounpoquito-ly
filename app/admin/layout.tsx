import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/");
  return <>{children}</>;
}
