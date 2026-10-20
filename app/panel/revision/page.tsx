import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import RevisionCliente from "./revision-cliente";

export const dynamic = "force-dynamic";

export default async function RevisionPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  const { data: archivos } = await sb
    .from("archivos_procesados")
    .select("id_archivo_drive, nombre, tipo_documento, numero_comprobante, fecha_documento, estado, id_proveedor, id_comprobante, fecha_registro")
    .eq("estado", "revision")
    .order("fecha_registro", { ascending: false });

  const { data: proveedores } = await sb
    .from("proveedores")
    .select("id_proveedor, razon_social, cuit")
    .eq("estado", "ACTIVO")
    .order("razon_social");

  return <RevisionCliente archivos={archivos ?? []} proveedores={proveedores ?? []} />;
}
