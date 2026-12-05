import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import { puedeControl } from "@/lib/modos-panel";

// Modo Control (solo administrador). Sin márgenes: no se devuelven nunca.
export async function GET() {
  const { user, rol } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeControl(rol)) return Response.json({ error: "No autorizado" }, { status: 403 });
  const sb = supabaseAdmin();
  const cols = "id_producto,codigo_interno,nombre,categoria,es_fraccion,tipo_fraccion,cantidad_fraccion,id_producto_padre,costo_base,descuento_pct,iva_pct,percepcion_pct,retencion_pct,estado";
  const prods = await traerTodo<Record<string, unknown>>((d, h) => sb.from("productos").select(cols).order("id_producto").range(d, h));
  if (prods.error) return Response.json({ error: "No se pudieron leer los productos" }, { status: 500 });
  const precios = await traerTodo<{ id_producto: number; costo_unitario: unknown; precio_publico: unknown; precio_reventa: unknown }>((d, h) =>
    sb.from("precios").select("id_producto,costo_unitario,precio_publico,precio_reventa").order("id_producto").range(d, h));
  const porId = new Map((precios.data ?? []).map((p) => [p.id_producto, p]));
  const filas = (prods.data ?? []).map((p) => {
    const pr = porId.get(p.id_producto as number);
    return { ...p, total_y: pr?.costo_unitario == null ? null : Number(pr.costo_unitario),
      precio_publico: pr?.precio_publico == null ? null : Number(pr.precio_publico), precio_reventa: pr?.precio_reventa == null ? null : Number(pr.precio_reventa) };
  });
  return Response.json({ filas });
}
