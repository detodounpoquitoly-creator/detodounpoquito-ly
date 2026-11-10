import { usuarioActual } from "@/lib/supabase/server";
import StockRapido from "./stock-rapido";

export default async function StockRapidoPage() {
  const { rol, permisos } = await usuarioActual();
  return <StockRapido puedeEditar={(rol === "administrador" || permisos.includes("productos.stock"))} />;
}
