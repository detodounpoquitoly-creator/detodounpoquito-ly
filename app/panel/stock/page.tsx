import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
type Fila = { id_producto:number; codigo_interno:string; nombre:string; categoria:string; es_fraccion:boolean; tipo_fraccion:string|null; stock_actual:number; stock_minimo:number; precio_publico:number|null };
export default async function Stock() {
  const sb = await supabaseServer();
  const { data } = await sb.from("panel_productos").select("*").order("nombre");
  const filas = (data ?? []) as Fila[];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Stock</h1>
        <Link href="/panel/stock/nuevo" className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent/90">+ Nuevo producto</Link>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr>{["Código","Producto","Categoría","Stock","Mínimo","Precio"].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">Sin productos cargados.</td></tr>}
            {filas.map((f) => (
              <tr key={f.id_producto} className="border-t border-line">
                <td className="px-4 py-3 text-muted">{f.codigo_interno}</td>
                <td className="px-4 py-3 font-medium">{f.nombre}{f.es_fraccion && <span className="ml-2 text-xs text-muted">fraccionado</span>}</td>
                <td className="px-4 py-3 text-muted">{f.categoria}</td>
                <td className={`px-4 py-3 font-semibold ${Number(f.stock_actual) < 0 ? "text-red-500" : Number(f.stock_actual) <= Number(f.stock_minimo) ? "text-accent" : ""}`}>{Number(f.stock_actual)}{Number(f.stock_actual) < 0 && " ⚠ revisar"}</td>
                <td className="px-4 py-3 text-muted">{Number(f.stock_minimo)}</td>
                <td className="px-4 py-3">{f.precio_publico != null ? Number(f.precio_publico).toLocaleString("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
