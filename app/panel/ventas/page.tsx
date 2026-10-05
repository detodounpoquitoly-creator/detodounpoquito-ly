import { supabaseServer } from "@/lib/supabase/server";
import NuevaVenta, { type Prod } from "./nueva-venta";
export default async function Ventas() {
  const sb = await supabaseServer();
  const [p, m, c] = await Promise.all([
    sb.from("panel_productos").select("id_producto,codigo_interno,nombre,marca,es_fraccion,tipo_fraccion,stock_actual,precio_publico,precio_oferta").eq("estado", "ACTIVO").order("nombre"),
    sb.from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio"),
    sb.from("clientes").select("id_cliente,nombre").eq("estado", "ACTIVO").order("nombre"),
  ]);
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Nueva venta</h1>
      <NuevaVenta productos={(p.data ?? []) as Prod[]} medios={m.data ?? []} clientes={c.data ?? []} />
    </div>
  );
}
