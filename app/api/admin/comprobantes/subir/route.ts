import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Sube la imagen o PDF de un comprobante al bucket privado y devuelve la ruta del objeto.
// Se guarda la ruta, no la URL: las URLs firmadas vencen.
const MAX = 10 * 1024 * 1024;
const TIPOS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf",
};

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("archivo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "El archivo supera los 10 MB" }, { status: 413 });

  const ext = TIPOS[file.type];
  if (!ext) return NextResponse.json({ error: "Formato no admitido (JPG, PNG, WEBP o PDF)" }, { status: 415 });

  const ahora = new Date();
  const path = `${ahora.getFullYear()}/${crypto.randomUUID()}.${ext}`;
  const up = await supabaseAdmin().storage.from("comprobantes").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });

  return NextResponse.json({ path });
}
