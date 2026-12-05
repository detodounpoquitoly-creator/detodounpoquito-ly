import { notFound, redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import ComprobanteUnificado from "@/components/panel/ComprobanteUnificado";

export const metadata = { title: "Comprobante | De Todo Un Poquito" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { rol, sb } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) notFound();

  const { data: comp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (!comp) notFound();

  const [{ data: items }, { data: proveedores }, catalogo] = await Promise.all([
    sb.from("items_compra").select("*").eq("id_comprobante", idComp).order("id_item"),
    sb.from("proveedores").select("id_proveedor,razon_social,cuit").order("razon_social"),
    // Para vincular renglones a productos.
    traerTodo<{ id_producto: number; nombre: string }>((a, b) =>
      sb.from("productos").select("id_producto,nombre").eq("estado", "ACTIVO").order("id_producto").range(a, b)),
  ]);
  const prov = (proveedores ?? []).find((p) => p.id_proveedor === comp.id_proveedor);

  const ids = [...new Set((items ?? []).map((i) => i.id_producto).filter((x): x is number => !!x))];
  const [{ data: prods }, { data: precios }] = ids.length
    ? await Promise.all([
        sb.from("productos").select("id_producto,nombre,costo_base,descuento_pct,stock_actual").in("id_producto", ids),
        sb.from("precios").select("id_producto,costo_unitario").in("id_producto", ids),
      ])
    : [{ data: [] }, { data: [] }];

  // Costo actual = costo base limpio X (productos.costo_base), comparable con el bruto del renglón.
  // No se usa precios.costo_unitario (Total Y con IVA y percepciones) salvo que el producto no tenga costo_base.
  const baseProd = new Map((prods ?? []).map((p) => [p.id_producto, p]));
  const costosComparables = (precios ?? []).map((c) => {
    const x = Number(baseProd.get(c.id_producto)?.costo_base);
    return x > 0 ? { ...c, costo_unitario: x } : c;
  });

  // Imagen del borrador: se firma del lado del servidor (bucket privado, 10 minutos).
  let imagenUrl: string | null = null;
  if (comp.imagen_path) {
    const { data: firmada } = await supabaseAdmin().storage.from("comprobantes").createSignedUrl(comp.imagen_path, 600);
    imagenUrl = firmada?.signedUrl ?? null;
  }

  return (
    <ComprobanteUnificado
      comp={comp}
      items={items ?? []}
      proveedor={prov?.razon_social ?? "—"}
      cuit={prov?.cuit ?? null}
      proveedores={proveedores ?? []}
      catalogo={catalogo.data ?? []}
      productos={prods ?? []}
      costos={costosComparables}
      imagenUrl={imagenUrl}
    />
  );
}
