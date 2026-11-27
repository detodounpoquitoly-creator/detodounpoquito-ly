import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

const TIPOS = ["image/jpeg", "image/png", "image/webp"];

export async function POST(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("archivo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta la imagen" }, { status: 400 });
  if (!TIPOS.includes(file.type)) return NextResponse.json({ error: "Usá JPG, PNG o WebP" }, { status: 415 });
  if (file.size > 5_000_000) return NextResponse.json({ error: "La imagen supera 5 MB" }, { status: 413 });
  const idTarjeta = Number(form?.get("id") || 0);

  const sb = supabaseAdmin();
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  const ruta = `saphirus/${idTarjeta || "nueva"}-${Date.now()}.${ext}`;
  const up = await sb.storage.from("portada").upload(ruta, await file.arrayBuffer(), { contentType: file.type, upsert: true });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
  const url = sb.storage.from("portada").getPublicUrl(ruta).data.publicUrl;

  if (Number.isInteger(idTarjeta) && idTarjeta > 0) {
    const act = await sb.from("saphirus_catalogo").update({
      imagen_url: url,
      usuario_actualizacion: (user.email || nombre || "staff").slice(0, 150),
      fecha_actualizacion: new Date().toISOString(),
    }).eq("id", idTarjeta);
    if (act.error) return NextResponse.json({ error: act.error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, url });
}
