import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Invitados: hasta 8 pedidos por minuto por IP (por instancia; frena el abuso básico del RPC anon).
const intentos = new Map<string, { n: number; t: number }>();
function demasiados(ip: string) {
  const ahora = Date.now();
  const previo = intentos.get(ip);
  if (!previo || ahora - previo.t > 60_000) { intentos.set(ip, { n: 1, t: ahora }); return false; }
  previo.n += 1;
  return previo.n > 8;
}

export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();

  const body = await req.json().catch(() => ({}));
  const { items, medio_pago, notas, nombre, telefono, email, codigo_ref } = body;

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "Carrito vacío" }, { status: 400 });
  }

  if (!user) {
    if (typeof nombre !== "string" || !nombre.trim() || typeof telefono !== "string" || !telefono.trim()) {
      return NextResponse.json({ error: "Ingresá tu nombre y WhatsApp para hacer el pedido" }, { status: 400 });
    }
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "sin-ip";
    if (demasiados(ip)) {
      return NextResponse.json({ error: "Demasiados pedidos seguidos. Probá en un minuto." }, { status: 429 });
    }
  }

  // Use the database function 'crear_pedido' to ensure relational integrity,
  // stock validation, and stock deduction in a single transaction.
  const { data: ventaId, error } = await sb.rpc("crear_pedido", {
    p_items: items,
    p_id_medio: medio_pago,
    p_nota: notas || "",
    p_codigo_ref: codigo_ref || null,
    p_nombre: user ? null : nombre.trim(),
    p_telefono: user ? null : telefono.trim(),
    p_email: typeof email === "string" && email.trim() ? email.trim() : null,
  });

  if (error) {
    console.error("Error creando pedido via RPC:", error);
    return NextResponse.json({ error: error.message || "No pudimos crear el pedido" }, { status: 500 });
  }

  console.log("Venta creada exitosamente:", ventaId);
  return NextResponse.json({ id_venta: ventaId });
}
