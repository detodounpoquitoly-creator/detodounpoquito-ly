import { usuarioActual } from "@/lib/supabase/server";
import { validarConteo, puedeMostrador } from "@/lib/modos-panel";

// Conteo de stock: escritura solo con confirmado:true y por la RPC confirmar_stock_real (con la sesión del usuario).
// Los hijos fraccionados no se cuentan: muestran el stock del padre.
export async function POST(req: Request) {
  const { user, rol, permisos, sb } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeMostrador(rol, permisos)) return Response.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || b.confirmado !== true) return Response.json({ error: "Falta confirmación explícita" }, { status: 400 });
  const id = Number(b.id_producto);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Producto inválido" }, { status: 400 });
  const cant = validarConteo(b.cantidad);
  if (!cant.ok) return Response.json({ error: cant.error }, { status: 400 });
  const { data: prod } = await sb.from("productos").select("id_producto_padre,estado").eq("id_producto", id).maybeSingle();
  if (!prod) return Response.json({ error: "Producto no encontrado" }, { status: 404 });
  if (prod.id_producto_padre != null) return Response.json({ error: "Los fraccionados muestran el stock del padre: contar el padre" }, { status: 400 });
  const r = await sb.rpc("confirmar_stock_real", { p_id_producto: id, p_cantidad: cant.valor, p_nota: "Conteo mostrador" });
  if (r.error) return Response.json({ error: r.error.message }, { status: 500 });
  return Response.json({ ok: true, stock: cant.valor });
}
