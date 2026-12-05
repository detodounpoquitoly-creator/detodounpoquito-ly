import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import { proyectarMostrador, puedeMostrador } from "@/lib/modos-panel";

// Modo Mostrador: solo columnas de CAMPOS_MOSTRADOR + precio público y reventa. Nunca costos, impuestos ni márgenes.
export async function GET() {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeMostrador(rol, permisos)) return Response.json({ error: "No autorizado" }, { status: 403 });
  const sb = supabaseAdmin();
  const prods = await traerTodo<Record<string, unknown>>((d, h) => sb.from("productos").select("id_producto,codigo_interno,nombre,seccion,categoria,stock_actual,id_producto_padre,cantidad_fraccion,tipo_fraccion").eq("estado", "ACTIVO").order("id_producto").range(d, h));
  if (prods.error) return Response.json({ error: "No se pudieron leer los productos" }, { status: 500 });
  const precios = await traerTodo<{ id_producto: number; precio_publico: unknown; precio_reventa: unknown }>((d, h) =>
    sb.from("precios").select("id_producto,precio_publico,precio_reventa").order("id_producto").range(d, h));
  const porId = new Map((precios.data ?? []).map((p) => [p.id_producto, p]));
  const filas = (prods.data ?? []).map((p) => proyectarMostrador(p, porId.get(p.id_producto as number)));
  return Response.json({ filas });
}
