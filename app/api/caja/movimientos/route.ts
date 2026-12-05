import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import { supabaseAdmin } from "@/lib/supabase/admin";

// POST /api/caja/movimientos  { importe, nota }  -> anota un movimiento del día.
export async function POST(req: NextRequest) {
  const { user, rol, nombre, permisos } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (!puede(rol, permisos, "ventas")) return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as { importe?: unknown; nota?: unknown };
  const importe = Number(b.importe);
  if (!Number.isFinite(importe) || importe === 0) {
    return NextResponse.json({ error: "El importe no puede ser 0." }, { status: 400 });
  }
  if (Math.abs(importe) > 999_999_999) {
    return NextResponse.json({ error: "El importe es demasiado grande." }, { status: 400 });
  }
  const nota = typeof b.nota === "string" ? b.nota.trim().slice(0, 200) : "";

  const { data, error } = await supabaseAdmin()
    .from("caja_movimientos")
    .insert({
      importe: Math.round(importe * 100) / 100,
      nota: nota || null,
      id_usuario: user.id,
      usuario: nombre ?? user.email ?? null,
    })
    .select("id,fecha,hora,importe,nota,usuario")
    .single();

  if (error) {
    const falta = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json(
      { error: falta ? "Falta correr la migración 20261205_caja_y_fraccion.sql." : error.message },
      { status: falta ? 503 : 500 },
    );
  }
  return NextResponse.json({ ok: true, movimiento: data });
}
