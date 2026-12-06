import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/supabase/todo";
import MapeoItems, { type ItemSinVincular, type Producto } from "./mapeo-items";

export const dynamic = "force-dynamic";

type ProveedorRef = { id_proveedor: number; razon_social: string } | null;
type CompRef = { tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string; proveedores: ProveedorRef | ProveedorRef[] } | null;
type ItemCrudo = {
  id_item: number; codigo_proveedor: string | null; descripcion_original: string; cantidad: number; precio_unitario: number; importe_total: number;
  comprobantes_compra: CompRef | CompRef[];
};

function normItem(i: ItemCrudo): ItemSinVincular {
  const comp = Array.isArray(i.comprobantes_compra) ? i.comprobantes_compra[0] : i.comprobantes_compra;
  const prov = Array.isArray(comp?.proveedores) ? comp.proveedores[0] : comp?.proveedores;
  return {
    id_item: i.id_item,
    codigo_proveedor: i.codigo_proveedor,
    descripcion_original: i.descripcion_original,
    cantidad: String(i.cantidad),
    precio_unitario: String(i.precio_unitario),
    importe_total: String(i.importe_total),
    tipo_comprobante: comp?.tipo_comprobante ?? "",
    numero_comprobante: comp?.numero_comprobante ?? "",
    fecha_comprobante: comp?.fecha_comprobante ?? "",
    razon_social: prov?.razon_social ?? "",
    id_proveedor: prov?.id_proveedor ?? 0,
  };
}

const ITEM_SELECT = `
  id_item, codigo_proveedor, descripcion_original,
  cantidad, precio_unitario, importe_total, estado_coincidencia,
  comprobantes_compra!inner (
    tipo_comprobante, numero_comprobante, fecha_comprobante,
    proveedores!inner ( id_proveedor, razon_social )
  )
`;

export default async function MapeoPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  // Si la migración aún no corrió, la lista queda vacía y el casillero igual permite escribir
  const { data: accionesDb } = await sb.from("acciones_item").select("nombre").order("nombre");
  const acciones = (accionesDb ?? []).map((a: { nombre: string }) => a.nombre);

  const [{ data: items }, { data: itemsParaCrear }, { data: productos }] = await Promise.all([
    // Items sin vincular (excluir CREAR_NUEVO, IGNORAR y DESCARTADO)
    sb.from("items_compra").select(ITEM_SELECT)
      .is("id_producto", null)
      // Con .or: un NOT IN solo deja afuera también los ítems sin estado (NULL)
      .or("estado_coincidencia.is.null,estado_coincidencia.not.in.(CREAR_NUEVO,IGNORAR,DESCARTADO)")
      .order("id_item"),
    // Items marcados para crear producto nuevo
    sb.from("items_compra").select(ITEM_SELECT)
      .is("id_producto", null)
      .eq("estado_coincidencia", "CREAR_NUEVO")
      .order("id_item"),
    // Todos los productos para el buscador (también inactivos: un ítem puede ser de un producto sin activar)
    traerTodo((a, b) => sb.from("productos").select("id_producto, codigo_interno, nombre, categoria, estado")
      .order("nombre").order("id_producto").range(a, b)),
  ]);

  // Deduplicar: un ítem representante por descripción+proveedor, con cuenta de repeticiones
  const rawItems = (items ?? []).map(normItem);
  const mapaDedup = new Map<string, typeof rawItems[0]>();
  const conteoDedup = new Map<string, number>();
  for (const item of rawItems) {
    const clave = `${item.id_proveedor}__${item.descripcion_original}`;
    conteoDedup.set(clave, (conteoDedup.get(clave) ?? 0) + 1);
    if (!mapaDedup.has(clave)) mapaDedup.set(clave, item);
  }
  const itemsNorm = Array.from(mapaDedup.values()).map((item) => ({
    ...item,
    repeticiones: conteoDedup.get(`${item.id_proveedor}__${item.descripcion_original}`) ?? 1,
  }));

  const itemsParaCrearNorm = (itemsParaCrear ?? []).map(normItem);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Mapeo de ítems</h1>
          <p className="text-sm text-muted mt-0.5">
            Vinculá cada ítem de comprobante con su producto del catálogo
          </p>
        </div>
        <div className="flex gap-2">
          <span className="rounded-full bg-accent/10 text-accent px-3 py-1 text-sm font-semibold">
            {itemsNorm.length} pendientes
          </span>
          {itemsParaCrearNorm.length > 0 && (
            <span className="rounded-full bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 px-3 py-1 text-sm font-semibold">
              {itemsParaCrearNorm.length} para crear
            </span>
          )}
        </div>
      </div>
      <MapeoItems
        items={itemsNorm}
        itemsParaCrear={itemsParaCrearNorm}
        productos={(productos ?? []) as Producto[]}
        acciones={acciones}
      />
    </div>
  );
}
