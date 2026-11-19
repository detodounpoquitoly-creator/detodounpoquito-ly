import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ListaVista from "./lista-vista";

export const metadata = { title: "Lista (vista nueva) | DTup" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <ListaVista rol={rol} />;
}
