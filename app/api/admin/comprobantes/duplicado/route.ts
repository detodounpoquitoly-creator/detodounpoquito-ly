import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Control temprano de duplicados: dado el SHA-256 del archivo elegido, dice si ya hay un
// comprobante con ese mismo archivo (mismo documento aunque se renombre o se copie).
// Si la columna hash_archivo todavía no existe (migración sin correr), responde que no hay
// duplicado: nunca bloquea la carga por eso.
export async function GET(req: NextRequest) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const hash = (req.nextUrl.searchParams.get("hash") ?? "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) return NextResponse.json({ error: "Hash inválido" }, { status: 400 });

  const { data, error } = await sb.from("comprobantes_compra")
    .select("id_comprobante,numero_comprobante,estado")
    .eq("hash_archivo", hash).order("id_comprobante", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") return NextResponse.json({ existe: false });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ existe: !!data, comprobante: data ?? null });
}
