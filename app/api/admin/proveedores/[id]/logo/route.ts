import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// POST: sube el logo del proveedor al bucket público "portada" (portada/proveedores/<id>).
// FormData: archivo (imagen) o url (se descarga y se guarda igual).
// Devuelve { logo_url, logo_path } y deja el path en proveedores.logo_path.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idProv = Number(id);
  if (!idProv) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 });

  const admin = supabaseAdmin();
  let bytes: ArrayBuffer | null = null;
  let tipo = "image/png";
  let ext = "png";

  const form = await request.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (archivo && typeof archivo !== "string") {
    if (archivo.size > 5_000_000) return NextResponse.json({ error: "La imagen supera 5 MB" }, { status: 400 });
    bytes = await archivo.arrayBuffer();
    tipo = archivo.type || tipo;
    ext = (archivo.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  } else {
    const url = String(form?.get("url") ?? "").trim();
    if (!url) return NextResponse.json({ error: "Falta el archivo o la URL del logo" }, { status: 400 });
    const r = await fetch(url);
    if (!r.ok) return NextResponse.json({ error: `No se pudo descargar la imagen (${r.status})` }, { status: 400 });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 5_000_000) return NextResponse.json({ error: "La imagen supera 5 MB" }, { status: 400 });
    bytes = buf;
    tipo = r.headers.get("content-type")?.split(";")[0] || tipo;
    const m = /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(url);
    ext = m?.[1]?.toLowerCase() || (tipo.includes("jpeg") ? "jpg" : tipo.includes("webp") ? "webp" : "png");
  }

  const ruta = `proveedores/${idProv}.${ext}`;
  const up = await admin.storage.from("portada").upload(ruta, bytes!, { contentType: tipo, upsert: true });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });

  const logoUrl = admin.storage.from("portada").getPublicUrl(ruta).data.publicUrl;
  const act = await admin.from("proveedores").update({ logo_path: ruta }).eq("id_proveedor", idProv);
  if (act.error) return NextResponse.json({ error: act.error.message }, { status: 500 });

  return NextResponse.json({ ok: true, logo_path: ruta, logo_url: logoUrl });
}
