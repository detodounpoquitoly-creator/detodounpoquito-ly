import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Mercado Pago avisa acá. No confiamos en el aviso: consultamos el pago a MP y recién ahí confirmamos.
async function procesar(req: NextRequest) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "config" }, { status: 503 });
  const url = req.nextUrl;
  let body: any = null;
  try { body = await req.json(); } catch {}
  const tipo = body?.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const id = body?.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id");
  if (tipo !== "payment" || !id) return NextResponse.json({ ok: true });

  const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(id))}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return NextResponse.json({ error: "mp" }, { status: 502 }); // MP reintenta
  const pago = await r.json();
  if (pago.status !== "approved") return NextResponse.json({ ok: true });
  const idVenta = Number(pago.external_reference);
  if (!Number.isInteger(idVenta)) return NextResponse.json({ ok: true });

  const { error } = await supabaseAdmin().rpc("confirmar_pago_web", { p_id_venta: idVenta, p_mp_payment_id: String(pago.id), p_monto: Number(pago.transaction_amount) });
  if (error) return NextResponse.json({ error: "db" }, { status: 500 }); // MP reintenta
  return NextResponse.json({ ok: true });
}
export const POST = procesar;
export const GET = procesar;
