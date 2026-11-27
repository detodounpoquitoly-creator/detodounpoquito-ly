import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import SaphirusCatalogo from "./saphirus-catalogo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Catálogo Stock | De Todo Un Poquito" };

type Producto = { id_producto: number; nombre: string; stock_actual: number; marca: string | null; codigo_ean: string | null; imagen_url: string | null };

export default async function Page() {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador" && rol !== "vendedor") redirect("/panel");

  const sb = supabaseAdmin();
  const [tarjetasRes, productosRes] = await Promise.all([
    sb.from("saphirus_catalogo")
      .select("id,id_producto,aroma,nombre,marca,ean,sku,imagen_url,cantidad,tamano,usuario_actualizacion,fecha_actualizacion")
      .order("nombre").order("aroma"),
    sb.from("productos").select("id_producto,nombre,stock_actual,marca,codigo_ean,imagen_url").order("nombre").limit(2000),
  ]);

  const productos = (productosRes.data ?? []) as Producto[];
  const porId = new Map(productos.map((p) => [p.id_producto, p]));
  const tarjetas = (tarjetasRes.data ?? []).map((t) => {
    const p = porId.get(t.id_producto);
    return {
      ...t,
      producto_nombre: p?.nombre || t.nombre,
      stock_actual: Number(p?.stock_actual || 0),
      imagen_url: t.imagen_url || p?.imagen_url || null,
    };
  });

  return (
    <SaphirusCatalogo
      admin={rol === "administrador"}
      tarjetasIniciales={tarjetas}
      productos={productos}
      error={tarjetasRes.error?.message || null}
    />
  );
}
