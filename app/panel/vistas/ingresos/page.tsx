import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import IngresosVista from "./ingresos-vista";

export const metadata = { title: "Ingresos (vista nueva) | DTup" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <IngresosVista rol={rol} />;
}
