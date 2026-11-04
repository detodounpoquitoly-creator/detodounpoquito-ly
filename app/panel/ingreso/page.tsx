import { supabaseServer } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/supabase/todo";
import Link from "next/link";
import IngresoForm, { type P } from "./ingreso-form";
export default async function Ingreso() {
  const sb = await supabaseServer();
  // Hay más de 1000 productos activos: traerTodo pide en tandas (una sola consulta corta en 1000).
  const { data } = await traerTodo((a, b) => sb.from("productos").select("id_producto,codigo_interno,nombre,es_fraccion,tipo_fraccion,stock_actual")
    .eq("estado", "ACTIVO").order("nombre").order("id_producto").range(a, b));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Ingreso de mercadería</h1>
        <nav className="flex gap-2 text-sm">
          <span className="rounded-md border border-line bg-hover px-3 py-1.5 font-semibold">Carga</span>
          <Link href="/panel/ingreso/ingresos" className="rounded-md border border-line bg-panel px-3 py-1.5 hover:bg-hover">Ingresos</Link>
        </nav>
      </div>
      <IngresoForm productos={(data ?? []) as P[]} />
    </div>
  );
}
