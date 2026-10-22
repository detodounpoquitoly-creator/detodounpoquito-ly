import { guardia } from "@/lib/permisos";

export default async function CuentasProveedorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await guardia("proveedores");
  return children;
}
