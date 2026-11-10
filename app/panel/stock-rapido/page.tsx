import { usuarioActual } from "@/lib/supabase/server";
import StockRapido from "./stock-rapido";

export default async function StockRapidoPage() {
  const { rol, permisos } = await usuarioActual();
  const admin = rol === "administrador";
  return (
    <StockRapido
      puedeEditar={admin || permisos.includes("productos.stock")}
      puedeImagen={admin || permisos.includes("productos.imagen")}
    />
  );
}
