import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import { supabaseAdmin } from "@/lib/supabase/admin";

// DELETE /api/caja/movimientos/[id] -> borra un movimiento del día.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (!puede(rol, permisos, "ventas")) return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return NextResponse.json({ error: "Movimiento inválido" }, { status: 400 });

  const { error } = await supabaseAdmin().from("caja_movimientos").delete().eq("id", n);
  if (error) {
    const falta = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json(
      { error: falta ? "Falta correr la migración 20261205_caja_y_fraccion.sql." : error.message },
      { status: falta ? 503 : 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
