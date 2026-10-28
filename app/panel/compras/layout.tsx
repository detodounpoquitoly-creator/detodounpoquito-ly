import { guardia } from "@/lib/permisos";
import AccesosComprobantes from "@/components/panel/AccesosComprobantes";
export default async function Guardia({ children }: { children: React.ReactNode }) {
  await guardia("compras");
  return <><AccesosComprobantes />{children}</>;
}
