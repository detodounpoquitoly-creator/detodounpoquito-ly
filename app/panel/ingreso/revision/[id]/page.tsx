import { notFound, redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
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

  const [{ data: items }, { data: prov }] = await Promise.all([
    sb.from("items_compra").select("*").eq("id_comprobante", idComp).order("id_item"),
    sb.from("proveedores").select("razon_social,cuit").eq("id_proveedor", comp.id_proveedor).maybeSingle(),
  ]);

  const ids = [...new Set((items ?? []).map((i) => i.id_producto).filter((x): x is number => !!x))];
  const [{ data: prods }, { data: precios }] = ids.length
    ? await Promise.all([
        sb.from("productos").select("id_producto,nombre").in("id_producto", ids),
        sb.from("precios").select("id_producto,costo_unitario").in("id_producto", ids),
      ])
    : [{ data: [] }, { data: [] }];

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
      productos={prods ?? []}
      costos={precios ?? []}
      imagenUrl={imagenUrl}
    />
  );
}
