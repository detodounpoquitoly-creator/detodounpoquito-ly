import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// POST /api/revision/nota
// body: { id_comprobante: number, nota: string }
// Guarda la aclaración / solución a realizar para un comprobante cargado (vacía = borra la nota).
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { id_comprobante?: number; nota?: string };
  if (!body.id_comprobante) return NextResponse.json({ error: "id_comprobante requerido" }, { status: 400 });
  const nota = (body.nota ?? "").trim().slice(0, 2000) || null;

  const { error } = await sb
    .from("comprobantes_compra")
    .update({ nota_revision: nota })
    .eq("id_comprobante", body.id_comprobante);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
