import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import TableroApp, { type Baldosa } from "../tablero-app";

export const metadata = { title: "Sistema | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

export default async function SistemaPage() {
  const { user, rol, nombre, sb } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero/sistema");
  if (rol !== "administrador") redirect("/tablero");

  const baldosas: Baldosa[] = [
    {
      key: "comprobante",
      href: "/panel/cargadedocumentos",
      label: "Cargar documentos",
      descripcion: "Foto o archivo para el borrador",
    },
    {
      key: "movimientos",
      href: "/tablero/sistema/comprobantes",
      label: "Movimientos / Comprobantes",
      descripcion: "Filtrar por tipo, fecha, proveedor y estado",
    },
  ];

  // «Cargar documentos» abre el cartel que elige el proveedor ahí mismo.
  const { data: provs } = await sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social");

  return (
    <TableroApp
      titulo="Sistema"
      volver="/tablero"
      baldosas={baldosas}
      nombre={nombre ?? "Equipo"}
      rol={rol ?? ""}
      modoInterno={process.env.MODO_INTERNO === "1"}
      proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]}
    />
  );
}
