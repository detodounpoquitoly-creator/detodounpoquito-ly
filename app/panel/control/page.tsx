import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puedeControl } from "@/lib/modos-panel";
import Control from "./control";

export default async function ControlPage() {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (!puedeControl(rol)) redirect("/panel");
  return <Control />;
}
