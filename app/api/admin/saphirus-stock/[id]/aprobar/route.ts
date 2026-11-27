import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { DetalleSaphirus, ResumenSaphirus } from "@/lib/saphirus-stock";

export const dynamic = "force-dynamic";

const PENDIENTE = "SAPHIRUS_CATALOGO_PENDIENTE";
const APROBANDO = "SAPHIRUS_CATALOGO_APROBANDO";
const APROBADO = "SAPHIRUS_CATALOGO_APROBADO";
const PARCIAL = "SAPHIRUS_CATALOGO_PARCIAL";

type DatosImportacion = {
  archivo: string;
  usuario_email: string;
  detalle: DetalleSaphirus[];
  resumen: ResumenSaphirus;
  aprobacion?: { por: string; fecha: string; aplicados: number; errores: string[]; nota?: string };
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede aprobar" }, { status: 403 });

  const { id } = await params;
  const idImportacion = Number(id);
  if (!Number.isInteger(idImportacion) || idImportacion <= 0) return NextResponse.json({ error: "Importación inválida" }, { status: 400 });
  const body = await req.json().catch(() => ({})) as { nota?: string };
  const nota = String(body.nota || "").slice(0, 300);
  const sb = supabaseAdmin();

  // Toma atómica: evita que dos administradores aprueben la misma importación.
  const { data: tomada, error: errorToma } = await sb.from("auditoria")
    .update({ accion: APROBANDO })
    .eq("id_auditoria", idImportacion)
    .eq("accion", PENDIENTE)
    .select("*")
    .maybeSingle();
  if (errorToma) return NextResponse.json({ error: errorToma.message }, { status: 500 });
  if (!tomada) return NextResponse.json({ error: "La importación ya no está pendiente" }, { status: 409 });

  const datos = tomada.datos_nuevos as unknown as DatosImportacion | null;
  if (!datos || !Array.isArray(datos.detalle)) {
    await sb.from("auditoria").update({ accion: PENDIENTE }).eq("id_auditoria", idImportacion);
    return NextResponse.json({ error: "La importación no tiene detalle" }, { status: 400 });
  }

  const aplicables = datos.detalle.filter((f) => f.valida && f.id_producto && Number.isFinite(f.cantidad) && f.cantidad >= 0);
  const ids = [...new Set(aplicables.map((f) => f.id_producto!))];
  const productos = new Map<number, { nombre: string; stock_actual: number; estado: string }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("productos")
      .select("id_producto,nombre,stock_actual,estado")
      .in("id_producto", ids.slice(i, i + 200));
    if (error) {
      await sb.from("auditoria").update({ accion: PENDIENTE }).eq("id_auditoria", idImportacion);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    for (const p of data ?? []) productos.set(p.id_producto, p);
  }

  const aplicados: Array<{ id_producto: number; nombre: string; anterior: number; nuevo: number }> = [];
  const errores: string[] = [];
  try {
    for (const f of aplicables) {
      const p = productos.get(f.id_producto!);
      if (!p) { errores.push(`${f.producto}: el producto ya no existe`); continue; }
      if (p.estado !== "ACTIVO") { errores.push(`${p.nombre}: el producto está ${p.estado}`); continue; }
      const { error } = await sb.rpc("confirmar_stock_real", {
        p_id_producto: f.id_producto!,
        p_cantidad: f.cantidad,
        p_nota: `Saphirus/Walker · catálogo #${idImportacion}`.slice(0, 100),
      });
      if (error) errores.push(`${p.nombre}: ${error.message}`);
      else aplicados.push({ id_producto: f.id_producto!, nombre: p.nombre, anterior: Number(p.stock_actual), nuevo: f.cantidad });
    }
  } catch (e) {
    errores.push(e instanceof Error ? e.message : "Error inesperado al aprobar");
  }

  const accionFinal = errores.length ? PARCIAL : APROBADO;
  const aprobacion = {
    por: (nombre || user.email || "admin").slice(0, 150),
    fecha: new Date().toISOString(),
    aplicados: aplicados.length,
    errores,
    nota,
    detalle: aplicados,
  };
  const { error: errorFinal } = await sb.from("auditoria").update({
    accion: accionFinal,
    descripcion: `Catálogo Saphirus/Walker ${errores.length ? "parcial" : "aprobado"}: ${aplicados.length} productos actualizados`,
    datos_nuevos: { ...datos, aprobacion },
  }).eq("id_auditoria", idImportacion);
  if (errorFinal) return NextResponse.json({ error: errorFinal.message, aplicados, errores }, { status: 500 });

  return NextResponse.json({ ok: errores.length === 0, estado: errores.length ? "PARCIAL" : "APROBADO", aplicados, errores }, { status: errores.length ? 207 : 200 });
}
