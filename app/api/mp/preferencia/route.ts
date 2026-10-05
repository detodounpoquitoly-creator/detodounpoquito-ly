import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ error: "Mercado Pago no está configurado todavía." }, { status: 503 });
  const { id_venta } = await req.json().catch(() => ({}));
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });

  // RLS: solo devuelve el pedido si es del usuario logueado. El monto sale SIEMPRE de la base.
  const { data: p } = await sb.from("ventas").select("id_venta,total,estado").eq("id_venta", Number(id_venta)).eq("canal", "WEB").maybeSingle();
  if (!p) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  if (p.estado !== "PENDIENTE") return NextResponse.json({ error: "Este pedido ya no está pendiente de pago." }, { status: 409 });

  const site = req.nextUrl.origin;
  const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ title: `Pedido #${p.id_venta} - De Todo Un Poquito`, quantity: 1, unit_price: Number(p.total), currency_id: "ARS" }],
      external_reference: String(p.id_venta),
      back_urls: { success: `${site}/pedidos?pago=ok`, pending: `${site}/pedidos?pago=pendiente`, failure: `${site}/pedidos?pago=error` },
      auto_return: "approved",
      notification_url: `${site}/api/mp/webhook`,
    }),
  });
  const j = await r.json();
  if (!r.ok || !j.init_point) return NextResponse.json({ error: "No pudimos iniciar el pago. Probá de nuevo desde Mis pedidos." }, { status: 502 });
  return NextResponse.json({ url: j.init_point });
}
