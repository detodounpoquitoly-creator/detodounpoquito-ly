import { guardia } from "@/lib/permisos";
export default async function Guardia({ children }: { children: React.ReactNode }) {
  await guardia("ingreso");
  return children;
}
