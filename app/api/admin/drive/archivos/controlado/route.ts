import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Marca como "procesado" un archivo de Drive que quedó sin comprobante y ya fue controlado a mano.
// Lo saca de la lista "Archivos sin comprobante". NUNCA toca el archivo original en Drive.
export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const id = typeof body?.id_archivo_drive === "string" ? body.id_archivo_drive.trim() : "";
  if (!id) return NextResponse.json({ error: "Falta id_archivo_drive" }, { status: 400 });

  const { data, error } = await supabaseAdmin().from("archivos_procesados")
    .update({ estado: "procesado" })
    .eq("id_archivo_drive", id).eq("estado", "revision").is("id_comprobante", null)
    .select("id_archivo_drive");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Archivo no encontrado o ya controlado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
