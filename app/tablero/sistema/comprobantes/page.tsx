import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import Movimientos from "./movimientos";

export const metadata = { title: "Movimientos | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

export default async function MovimientosPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero/sistema/comprobantes");
  if (rol !== "administrador") redirect("/tablero");

  const { data: provs } = await sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social");
  return <Movimientos proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]} />;
}
