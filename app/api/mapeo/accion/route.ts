import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// POST /api/mapeo/accion
// body: { id_item: number, accion: string }
// El ítem no es un producto: se guarda la acción a realizar (texto libre) y sale de pendientes.
// Si la acción no existía, se agrega a la lista de acciones reutilizables.
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { id_item?: number; accion?: string };
  const accion = (body.accion ?? "").trim().slice(0, 120);
  if (!body.id_item || !accion) return NextResponse.json({ error: "id_item y acción requeridos" }, { status: 400 });

  const { error: e1 } = await sb.from("acciones_item").upsert({ nombre: accion }, { onConflict: "nombre", ignoreDuplicates: true });
  if (e1) return NextResponse.json({ error: e1.message }, { status: 500 });

  const { error } = await sb
    .from("items_compra")
    .update({ estado_coincidencia: "DESCARTADO", accion })
    .eq("id_item", body.id_item);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
