import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// GET: qué pasaría al borrar el comprobante (deuda y stock). No escribe nada.
// Si la migración todavía no se corrió responde { disponible: false }.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  // Mismo permiso que borrar_comprobante: sólo la clave de servicio.
  const { data, error } = await supabaseAdmin().rpc("borrar_comprobante_previa", { p_id: idComp });
  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") return NextResponse.json({ disponible: false });
    return NextResponse.json({ error: error.message }, { status: error.code === "P0001" ? 404 : 500 });
  }
  return NextResponse.json({ disponible: true, previa: data });
}
