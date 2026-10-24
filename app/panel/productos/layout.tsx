import { guardia } from "@/lib/permisos";
export default async function Guardia({ children }: { children: React.ReactNode }) {
  await guardia("productos", "stock"); // vista unificada de productos y stock
  return children;
}
