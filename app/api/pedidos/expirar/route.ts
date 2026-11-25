import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Cron diario de Vercel (ver vercel.json): anula los pedidos web pendientes sin pago de más de 24 h
// y devuelve su stock (función expirar_pedidos_pendientes). Vercel manda "Authorization: Bearer CRON_SECRET".
export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { data, error } = await supabaseAdmin().rpc("expirar_pedidos_pendientes", { p_horas: 24 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, anulados: data ?? 0 });
}
