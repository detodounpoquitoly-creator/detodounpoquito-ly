import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ComprobantesVista from "./comprobantes-vista";

export const metadata = { title: "Comprobantes (vista nueva) | DTup" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <ComprobantesVista rol={rol} />;
}
