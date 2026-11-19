import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Sube una imagen de producto al bucket público "portada" y guarda la URL en productos.imagen_url.
export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("archivo");
  const idProducto = Number(fd?.get("id_producto"));
  if (!(file instanceof File) || !Number.isInteger(idProducto) || idProducto <= 0) {
    return NextResponse.json({ error: "Faltan archivo o producto" }, { status: 400 });
  }
  if (file.size > 5_000_000) return NextResponse.json({ error: "La imagen supera 5 MB" }, { status: 400 });
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  const ruta = `productos/${idProducto}-${Date.now()}.${ext}`;
  const sb = supabaseAdmin();
  const up = await sb.storage.from("portada").upload(ruta, await file.arrayBuffer(), { contentType: file.type, upsert: true });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
  const url = sb.storage.from("portada").getPublicUrl(ruta).data.publicUrl;
  const act = await sb.from("productos").update({ imagen_url: url }).eq("id_producto", idProducto);
  if (act.error) return NextResponse.json({ error: act.error.message }, { status: 500 });
  return NextResponse.json({ ok: true, url });
}
