import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Guarda el historial importado (total acumulado por producto) en una sola operacion.
// Body: { filas: [{ id_producto, ingresos, vencimiento, stock_referencia }], hasta: "YYYY-MM-DD" }
type FilaIn = { id_producto?: number; ingresos?: number; vencimiento?: string | null; stock_referencia?: number | null };

export async function POST(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as { filas?: FilaIn[]; hasta?: string } | null;
  const filas = Array.isArray(body?.filas) ? body!.filas! : [];
  const hasta = String(body?.hasta ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return NextResponse.json({ error: "Fecha de corte inválida" }, { status: 400 });
  if (filas.length === 0) return NextResponse.json({ error: "No hay filas para importar" }, { status: 400 });

  const sb = supabaseAdmin();
  let guardadas = 0;
  const errores: string[] = [];
  // Defensa: un producto no puede aparecer dos veces en el mismo INSERT ... ON CONFLICT.
  const porProducto = new Map<number, FilaIn>();
  for (const f of filas) {
    const id = Number(f.id_producto);
    if (!Number.isInteger(id) || id <= 0) continue;
    const prev = porProducto.get(id);
    if (!prev || Number(f.ingresos ?? 0) > Number(prev.ingresos ?? 0)) porProducto.set(id, f);
  }
  const filasUnicas = [...porProducto.values()];

  // En tandas: upsert por id_producto (los productos ya existen, solo se actualizan estas columnas).
  for (let i = 0; i < filasUnicas.length; i += 200) {
    const tanda = filasUnicas.slice(i, i + 200)
      .filter((f) => Number.isInteger(f.id_producto) && Number(f.id_producto) > 0)
      .map((f) => ({
        id_producto: Number(f.id_producto),
        ingresos_base: Number.isFinite(Number(f.ingresos)) ? Number(f.ingresos) : 0,
        ingresos_base_hasta: hasta,
        vencimiento: f.vencimiento && /^\d{4}-\d{2}-\d{2}$/.test(f.vencimiento) ? f.vencimiento : null,
        stock_referencia: f.stock_referencia != null && Number.isFinite(Number(f.stock_referencia)) ? Number(f.stock_referencia) : null,
      }));
    if (tanda.length === 0) continue;

    // El upsert de PostgREST arma un INSERT: se envía la fila completa del producto con los campos nuevos,
    // así ninguna columna NOT NULL queda nula.
    const ids = tanda.map((t) => t.id_producto);
    const { data: existentes, error: errSel } = await sb.from("productos").select("*").in("id_producto", ids);
    if (errSel) { errores.push(errSel.message); continue; }
    const porId = new Map((existentes ?? []).map((p) => [p.id_producto, p]));
    const payload = tanda
      .filter((t) => porId.has(t.id_producto))
      .map((t) => ({ ...porId.get(t.id_producto)!, ...t }));
    if (payload.length === 0) continue;

    const r = await sb.from("productos").upsert(payload, { onConflict: "id_producto" });
    if (r.error) errores.push(r.error.message);
    else guardadas += payload.length;
  }

  await sb.from("auditoria").insert({
    modulo: "STOCK", accion: "IMPORTAR_HISTORIAL",
    descripcion: `Historial importado: ${guardadas} productos, corte ${hasta}`.slice(0, 1000),
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
    datos_nuevos: { filas: filas.length, guardadas, hasta, errores },
  });

  if (errores.length) return NextResponse.json({ ok: false, guardadas, errores }, { status: 207 });
  return NextResponse.json({ ok: true, guardadas });
}
