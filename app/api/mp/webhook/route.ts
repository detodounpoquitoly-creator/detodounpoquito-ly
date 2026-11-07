import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

// El webhook no tiene sesión de usuario: escribe con la clave de servicio (sin RLS).
// Así mp_transacciones puede quedar con RLS activo y sin política anónima.
const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

export async function POST(req: NextRequest) {
  const { action, data } = await req.json();

  if (action !== "payment.created") return NextResponse.json({ ok: true });

  const { id: payment_id } = data;

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ error: "No token" }, { status: 500 });

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${payment_id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const pago = await res.json();

  if (pago.status === "approved") {
    const id_venta = Number(pago.external_reference);
    
    await sb.from("ventas").update({
      estado: "PAGADA",
      updated_at: new Date().toISOString(),
    }).eq("id_venta", id_venta);

    await sb.from("mp_transacciones").insert({
      id_venta,
      payment_id,
      status: "approved",
      amount: pago.transaction_amount,
    });
  }

  return NextResponse.json({ ok: true });
}