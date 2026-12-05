import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import Deposito from "./deposito";

export const metadata = { title: "Depósito | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero/deposito");
  if (rol === "cliente") redirect("/");

  const puedeEntrar =
    puede(rol, permisos, "productos") || puede(rol, permisos, "stock") || puede(rol, permisos, "ingreso");
  if (!puedeEntrar) redirect("/tablero");

  return <Deposito puedeEditar={rol === "administrador" || permisos.includes("ingreso")} />;
}
