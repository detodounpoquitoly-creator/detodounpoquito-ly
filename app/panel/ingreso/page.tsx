import { supabaseServer } from "@/lib/supabase/server";
import IngresoForm, { type P } from "./ingreso-form";
export default async function Ingreso() {
  const sb = await supabaseServer();
  const { data } = await sb.from("productos").select("id_producto,codigo_interno,nombre,es_fraccion,tipo_fraccion,stock_actual").eq("estado", "ACTIVO").order("nombre");
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Ingreso de mercadería</h1>
      <IngresoForm productos={(data ?? []) as P[]} />
    </div>
  );
}
