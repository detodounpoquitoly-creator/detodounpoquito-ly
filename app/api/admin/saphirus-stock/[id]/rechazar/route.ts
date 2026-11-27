import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { DetalleSaphirus, ResumenSaphirus } from "@/lib/saphirus-stock";

export const dynamic = "force-dynamic";

const PENDIENTE = "SAPHIRUS_CATALOGO_PENDIENTE";
const RECHAZADO = "SAPHIRUS_CATALOGO_RECHAZADO";

type DatosImportacion = {
  archivo: string;
  usuario_email: string;
  detalle: DetalleSaphirus[];
  resumen: ResumenSaphirus;
  rechazo?: { por: string; fecha: string; nota: string };
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede rechazar" }, { status: 403 });

  const { id } = await params;
  const idImportacion = Number(id);
  if (!Number.isInteger(idImportacion) || idImportacion <= 0) return NextResponse.json({ error: "Importación inválida" }, { status: 400 });
  const body = await req.json().catch(() => ({})) as { nota?: string };
  const nota = String(body.nota || "Rechazada por el administrador").slice(0, 300);
  const sb = supabaseAdmin();

  const { data, error } = await sb.from("auditoria")
    .update({ accion: RECHAZADO })
    .eq("id_auditoria", idImportacion)
    .eq("accion", PENDIENTE)
    .select("*")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "La importación ya no está pendiente" }, { status: 409 });

  const datos = data.datos_nuevos as unknown as DatosImportacion | null;
  const rechazo = { por: (nombre || user.email || "admin").slice(0, 150), fecha: new Date().toISOString(), nota };
  const { error: errorFinal } = await sb.from("auditoria").update({
    descripcion: `Catálogo Saphirus/Walker rechazado: ${datos?.archivo || idImportacion}`,
    datos_nuevos: { ...(datos || {}), rechazo },
  }).eq("id_auditoria", idImportacion);
  if (errorFinal) return NextResponse.json({ error: errorFinal.message }, { status: 500 });
  return NextResponse.json({ ok: true, estado: "RECHAZADO" });
}
