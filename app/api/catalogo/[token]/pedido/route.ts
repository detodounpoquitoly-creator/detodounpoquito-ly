import { supabaseAdmin } from "@/lib/supabase/admin";
import { json, opciones } from "@/lib/catalogo-cors";

export const OPTIONS = opciones;

// Crea el pedido igual que la tienda (venta PENDIENTE canal WEB, descuenta stock). Los precios los fija la base.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const device = (req.headers.get("x-device") ?? "").slice(0, 100);
  const b = await req.json().catch(() => null);
  if (!b || !device) return json({ error: "Pedido inválido" }, 400);
  const items = Array.isArray(b.items) ? b.items.slice(0, 200).map((i: { id_producto: unknown; cantidad: unknown }) => ({ id_producto: Number(i.id_producto), cantidad: Number(i.cantidad) })) : [];
  const { data, error } = await supabaseAdmin().rpc("crear_pedido_catalogo", {
    p_token: token, p_device: device, p_items: items, p_id_medio: Number(b.id_medio),
    p_nombre: String(b.nombre ?? "").slice(0, 100), p_telefono: String(b.telefono ?? "").slice(0, 30), p_nota: b.nota ? String(b.nota).slice(0, 300) : null,
  });
  if (error) return json({ error: error.message }, 400);
  return json({ id_venta: data });
}
