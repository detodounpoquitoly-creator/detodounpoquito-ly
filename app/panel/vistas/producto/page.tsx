import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ProductoVista from "./producto-vista";

export const metadata = { title: "Producto (vista nueva) | DTup" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return <ProductoVista rol={rol} />;
}
