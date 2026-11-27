import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Sin permiso" }, { status: 403 });

  const { id_comprobante } = await req.json();
  if (!id_comprobante) return NextResponse.json({ error: "id_comprobante requerido" }, { status: 400 });

  // Verificar que no queden ítems sin vincular
  const { data: check } = await sb
    .from("items_compra")
    .select("id_item")
    .eq("id_comprobante", id_comprobante)
    .is("id_producto", null)
    .not("estado_coincidencia", "in", '("CREAR_NUEVO","IGNORAR","DESCARTADO")')
    .limit(1);

  if (check && check.length > 0) {
    return NextResponse.json({ error: "El comprobante todavía tiene ítems sin vincular" }, { status: 422 });
  }

  const { error } = await sb
    .from("comprobantes_compra")
    .update({ estado: "APROBADO" })
    .eq("id_comprobante", id_comprobante);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
