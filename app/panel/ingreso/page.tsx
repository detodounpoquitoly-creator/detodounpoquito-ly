import { supabaseServer } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/supabase/todo";
import IngresoForm, { type P } from "./ingreso-form";
export default async function Ingreso() {
  const sb = await supabaseServer();
  // Hay más de 1000 productos activos: traerTodo pide en tandas (una sola consulta corta en 1000).
  const { data } = await traerTodo((a, b) => sb.from("productos").select("id_producto,codigo_interno,nombre,es_fraccion,tipo_fraccion,stock_actual")
    .eq("estado", "ACTIVO").order("nombre").order("id_producto").range(a, b));
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Ingreso de mercadería</h1>
      <IngresoForm productos={(data ?? []) as P[]} />
    </div>
  );
}
