import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ProveedorVista from "./proveedor-vista";

export const metadata = { title: "Proveedor (vista nueva) | DTup" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <ProveedorVista rol={rol} />;
}
