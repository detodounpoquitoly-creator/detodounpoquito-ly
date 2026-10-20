import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// POST /api/mapeo/descartar
// body: { id_item: number }
// Marca el ítem como DESCARTADO (ajuste, nota de crédito, bonificación — no es un producto)
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const { id_item } = await req.json().catch(() => ({})) as { id_item?: number };
  if (!id_item) return NextResponse.json({ error: "id_item requerido" }, { status: 400 });

  const { error } = await sb
    .from("items_compra")
    .update({ estado_coincidencia: "DESCARTADO" })
    .eq("id_item", id_item);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
