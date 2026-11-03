import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ComprobantesRecibidos from "@/components/panel/ComprobantesRecibidos";
import GestionComprobantes from "@/components/panel/GestionComprobantes";

export const metadata = {
  title: "Comprobantes Recibidos",
  description: "Gestión de comprobantes, ingresos y cuentas corrientes de proveedores",
};

export default async function ComprobantesRecibidosPage() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [acc, proveedores] = await Promise.all([
    sb.from("perfiles").select("rol,permisos").eq("id", user.id).single(),
    sb.from("proveedores").select("id_proveedor,razon_social,cuit").order("razon_social"),
  ]);

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Comprobantes Recibidos</h1>
      <GestionComprobantes />
      <ComprobantesRecibidos
        rol={acc.data?.rol ?? "cliente"} 
        permisos={acc.data?.permisos ?? []}
        proveedores={proveedores.data ?? []}
        usuario={user.email ?? ""}
      />
    </div>
  );
}
