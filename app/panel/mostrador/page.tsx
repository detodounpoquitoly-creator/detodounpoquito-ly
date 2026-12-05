import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puedeMostrador } from "@/lib/modos-panel";
import Mostrador from "./mostrador";

export default async function MostradorPage() {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (!puedeMostrador(rol, permisos)) redirect("/panel");
  return <Mostrador />;
}
