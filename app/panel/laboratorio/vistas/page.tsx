import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ArmadorVistas from "./armador";

export const metadata = { title: "Vistas de producto | Laboratorio" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <ArmadorVistas />;
}
