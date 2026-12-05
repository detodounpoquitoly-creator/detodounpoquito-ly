import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const FECHA_OK = /^\d{4}-\d{2}-\d{2}$/;

// PUT /api/caja/fondo  { fecha, fondo } -> fondo inicial del día (solo administrador).
export async function PUT(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as { fecha?: unknown; fondo?: unknown };
  const fecha = String(b.fecha ?? "");
  const fondo = Number(b.fondo);
  if (!FECHA_OK.test(fecha)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  if (!Number.isFinite(fondo) || fondo < 0 || fondo > 999_999_999) {
    return NextResponse.json({ error: "Fondo inválido" }, { status: 400 });
  }

  const { error } = await supabaseAdmin()
    .from("caja_dias")
    .upsert(
      { fecha, fondo: Math.round(fondo * 100) / 100, usuario: nombre ?? user.email ?? null, actualizado_en: new Date().toISOString() },
      { onConflict: "fecha" },
    );

  if (error) {
    const falta = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json(
      { error: falta ? "Falta correr la migración 20261205_caja_y_fraccion.sql." : error.message },
      { status: falta ? 503 : 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
