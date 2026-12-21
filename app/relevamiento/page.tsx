import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import RelevamientoCliente from "./relevamiento-cliente";

export const metadata = { title: "Relevamiento local (solo lectura) | DTup" };
export const dynamic = "force-dynamic";

// Pantalla compartible con el local: entra el administrador o un vendedor con
// el permiso "Stock" (solo consulta). No toca el menú del panel: es un link directo.
export default async function Page() {
  const { user, rol, nombre, permisos } = await usuarioActual();
  if (!user) redirect("/login?next=/relevamiento");
  if (rol === "cliente") redirect("/");
  if (!puede(rol, permisos, "stock")) redirect("/panel");
  return <RelevamientoCliente nombre={nombre} />;
}
