import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión" }, { status: 401 });

  const { items, medio_pago, direccion, notas } = await req.json();

  if (!items || items.length === 0) {
    return NextResponse.json({ error: "Carrito vacío" }, { status: 400 });
  }

  // Use the database function 'crear_pedido' to ensure relational integrity,
  // stock validation, and stock deduction in a single transaction.
  const { data: ventaId, error } = await sb.rpc("crear_pedido", {
    p_items: items,
    p_id_medio: medio_pago,
    p_nota: notas || "",
  });

  if (error) {
    console.error("Error creando pedido via RPC:", error);
    return NextResponse.json({ error: error.message || "No pudimos crear el pedido" }, { status: 500 });
  }

  console.log("Venta creada exitosamente:", ventaId);
  return NextResponse.json({ id_venta: ventaId });
}
