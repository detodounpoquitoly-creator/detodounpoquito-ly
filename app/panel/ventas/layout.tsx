import { guardia } from "@/lib/permisos";
export default async function Guardia({ children }: { children: React.ReactNode }) {
  // Ventas agrupa Nueva venta (permiso ventas) y Pedidos web y Registro (permiso pedidos).
  await guardia("ventas", "pedidos");
  return children;
}
