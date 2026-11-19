import { NextResponse, type NextRequest } from "next/server";
import { firmaValida } from "@/lib/mp-firma";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Webhook de Mercado Pago (payment.created / payment.updated).
//
// Seguridad:
// - Firma: si MP_WEBHOOK_SECRET está definido, se valida el header x-signature (HMAC-SHA256 del manifest
//   "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"). Firma inválida => 401.
// - Si MP_WEBHOOK_SECRET NO está definido: en producción (VERCEL_ENV=production) se rechaza con 503 para no
//   quedar abierto en silencio (MP reintenta); fuera de producción se acepta, sin confiar en el cuerpo, porque
//   el pago siempre se vuelve a consultar a la API de MP con el token del servidor.
// - Aunque la firma sea válida, el estado/monto/moneda salen de la API de MP, nunca del cuerpo recibido.
//
// Idempotencia: la venta pasa a PAGADA solo con la función confirmar_pago_web (bloquea la fila, solo desde
// PENDIENTE, exige monto >= total y registra el pago). mp_transacciones se escribe con upsert por payment_id.

const ok = () => NextResponse.json({ ok: true });

export async function POST(req: NextRequest) {
  // Cuerpo ilegible o sin forma esperada: se ignora con 200 para que MP no reintente basura.
  let cuerpo: unknown;
  try { cuerpo = await req.json(); } catch { return ok(); }
  const c = (cuerpo ?? {}) as { action?: unknown; type?: unknown; data?: { id?: unknown } };
  const accion = typeof c.action === "string" ? c.action : "";
  if (accion !== "payment.created" && accion !== "payment.updated") return ok();
  const rawId = c.data?.id;
  const paymentId = typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : "";
  if (!/^\d{1,20}$/.test(paymentId)) return ok();

  // Firma
  const secreto = process.env.MP_WEBHOOK_SECRET;
  if (secreto) {
    if (!firmaValida(secreto, req.headers, paymentId)) return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  } else if (process.env.VERCEL_ENV === "production") {
    console.error("[mp/webhook] MP_WEBHOOK_SECRET no configurado en producción: se rechaza la notificación");
    return NextResponse.json({ error: "Webhook sin configurar" }, { status: 503 });
  }

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ error: "No token" }, { status: 503 });

  // Siempre se consulta el pago real a MP.
  let pago: { status?: string; external_reference?: string; transaction_amount?: number; currency_id?: string };
  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return NextResponse.json({ error: "No se pudo consultar el pago" }, { status: 502 }); // MP reintenta
    pago = await res.json();
  } catch {
    return NextResponse.json({ error: "No se pudo consultar el pago" }, { status: 502 });
  }

  const idVenta = Number(pago.external_reference);
  if (!Number.isInteger(idVenta) || idVenta <= 0) return ok(); // pago ajeno a la tienda
  const monto = Number(pago.transaction_amount);
  const estadoMp = String(pago.status ?? "");

  const sb = supabaseAdmin();

  const { data: venta, error: errVenta } = await sb.from("ventas").select("id_venta,total,estado").eq("id_venta", idVenta).eq("canal", "WEB").maybeSingle();
  if (errVenta) return NextResponse.json({ error: "Error de base" }, { status: 500 });
  if (!venta) return ok();

  // Registro de la transacción (idempotente por payment_id), con el estado actual informado por MP.
  const { error: errTx } = await sb.from("mp_transacciones").upsert(
    { id_venta: idVenta, payment_id: paymentId, status: estadoMp, amount: Number.isFinite(monto) ? monto : null, updated_at: new Date().toISOString() },
    { onConflict: "payment_id" },
  );
  if (errTx) return NextResponse.json({ error: "Error de base" }, { status: 500 });

  if (estadoMp !== "approved") return ok();

  // Moneda y monto deben coincidir con la venta; si no, no se acredita (queda registrado arriba para revisión).
  if (pago.currency_id !== "ARS" || !Number.isFinite(monto) || monto + 0.01 < Number(venta.total)) {
    console.error("[mp/webhook] pago aprobado que no cuadra con la venta", { idVenta, paymentId, moneda: pago.currency_id });
    return ok();
  }
  if (venta.estado !== "PENDIENTE") return ok(); // YA_PAGADA / ANULADA: nunca se reabre

  const { data: r, error: errRpc } = await sb.rpc("confirmar_pago_web", { p_id_venta: idVenta, p_mp_payment_id: paymentId, p_monto: monto });
  if (errRpc) {
    // 23505: este payment_id ya quedó asignado (reintento concurrente): es éxito idempotente.
    if (errRpc.code === "23505") return ok();
    return NextResponse.json({ error: "Error de base" }, { status: 500 }); // MP reintenta
  }
  if (r !== "OK") console.error("[mp/webhook] confirmar_pago_web devolvió", r, { idVenta, paymentId });
  return ok();
}
