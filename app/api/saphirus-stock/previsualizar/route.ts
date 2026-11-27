import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enriquecerSaphirus, leerSaphirus, resumenSaphirus } from "@/lib/saphirus-stock";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as { contenido?: string } | null;
  const contenido = String(body?.contenido || "");
  if (!contenido) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });

  let lectura;
  try {
    lectura = leerSaphirus(contenido);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo leer el catálogo" }, { status: 400 });
  }
  const ids = [...new Set(lectura.detalle.map((f) => f.id_producto).filter((x): x is number => !!x))];
  const sb = supabaseAdmin();
  const productos: Array<{ id_producto: number; nombre: string; stock_actual: number; estado: string; imagen_url: string | null }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("productos")
      .select("id_producto,nombre,stock_actual,estado,imagen_url")
      .in("id_producto", ids.slice(i, i + 200));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    productos.push(...(data ?? []));
  }
  const detalle = enriquecerSaphirus(lectura.detalle, productos);
  return NextResponse.json({ ok: true, detalle, resumen: resumenSaphirus(detalle) });
}
