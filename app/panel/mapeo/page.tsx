import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import MapeoItems, { type ItemSinVincular, type Producto } from "./mapeo-items";

export const dynamic = "force-dynamic";

export default async function MapeoPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  // Items sin vincular (excluir CREAR_NUEVO ya marcados)
  const { data: items } = await sb
    .from("items_compra")
    .select(`
      id_item, codigo_proveedor, descripcion_original,
      cantidad, precio_unitario, importe_total, estado_coincidencia,
      comprobantes_compra!inner (
        tipo_comprobante, numero_comprobante, fecha_comprobante,
        proveedores!inner ( id_proveedor, razon_social )
      )
    `)
    .is("id_producto", null)
    .neq("estado_coincidencia", "CREAR_NUEVO")
    .order("id_item");

  // Todos los productos activos para el buscador
  const { data: productos } = await sb
    .from("productos")
    .select("id_producto, codigo_interno, nombre, categoria")
    .eq("estado", "ACTIVO")
    .order("nombre");

  // Normalizar la estructura anidada de Supabase
  const itemsNorm: ItemSinVincular[] = (items ?? []).map((i: any) => {
    const comp = Array.isArray(i.comprobantes_compra) ? i.comprobantes_compra[0] : i.comprobantes_compra;
    const prov = Array.isArray(comp?.proveedores) ? comp.proveedores[0] : comp?.proveedores;
    return {
      id_item: i.id_item,
      codigo_proveedor: i.codigo_proveedor,
      descripcion_original: i.descripcion_original,
      cantidad: i.cantidad,
      precio_unitario: i.precio_unitario,
      importe_total: i.importe_total,
      tipo_comprobante: comp?.tipo_comprobante ?? "",
      numero_comprobante: comp?.numero_comprobante ?? "",
      fecha_comprobante: comp?.fecha_comprobante ?? "",
      razon_social: prov?.razon_social ?? "",
      id_proveedor: prov?.id_proveedor ?? 0,
    };
  });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Mapeo de ítems</h1>
          <p className="text-sm text-muted mt-0.5">
            Vinculá cada ítem de comprobante con su producto del catálogo
          </p>
        </div>
        <span className="rounded-full bg-accent/10 text-accent px-3 py-1 text-sm font-semibold">
          {itemsNorm.length} sin vincular
        </span>
      </div>
      <MapeoItems items={itemsNorm} productos={(productos ?? []) as Producto[]} />
    </div>
  );
}
