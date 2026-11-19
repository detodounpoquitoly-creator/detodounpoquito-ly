import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { calcular, IVA_DEFAULT, precioConMargen } from "@/lib/calculos-costos";

// Recalcula el Total (Y) con la fórmula única y lo escribe en precios.costo_unitario.
// POST { id_producto, X, descPct, ivaPct, piibbPct, pivaPct }  →  graba Y.
// POST { simular: true, ... } → solo devuelve el cálculo, no escribe.
export async function POST(req: Request) {
  const { user, rol } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return Response.json({ error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return Response.json({ error: "JSON inválido" }, { status: 400 });
  const id = Number(b.id_producto);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Producto inválido" }, { status: 400 });

  const ivaPct = b.ivaPct == null || b.ivaPct === "" ? IVA_DEFAULT : Number(b.ivaPct);
  const res = calcular({
    X: Number(b.X) || 0,
    descPct: Number(b.descPct) || 0,
    ivaPct,
    piibbPct: Number(b.piibbPct) || 0,
    pivaPct: Number(b.pivaPct) || 0,
  });

  if (b.simular === true) return Response.json({ ok: true, simulado: true, ...res });

  // X se conserva en la columna base (si existe) para poder recalcular sin inflar el costo.
  const sb = supabaseAdmin();
  let aviso = "";
  const guardarBase = await sb.from("productos").update({ costo_base: Number(b.X) || 0, iva_pct: ivaPct }).eq("id_producto", id);
  if (guardarBase.error?.code === "42703" || guardarBase.error?.code === "PGRST204") {
    aviso = " (falta la migración costo_base/iva_pct)";
  }
  // Traer márgenes del producto para calcular los precios con el redondeo a centena (regla única).
  const [{ data: pr }, { data: mg }] = await Promise.all([
    sb.from("precios").select("margen_publico,margen_reventa").eq("id_producto", id).maybeSingle(),
    sb.from("margenes_categoria").select("categoria,presentacion,margen"),
  ]);
  const publico = precioConMargen(res.total, pr?.margen_publico ?? 0);
  const reventa = precioConMargen(res.total, pr?.margen_reventa ?? 0);
  const up = await sb.from("precios").update({
    costo_unitario: res.total, precio_publico: publico, precio_reventa: reventa,
    fecha_actualizacion: new Date().toISOString(),
  }).eq("id_producto", id);
  if (up.error) return Response.json({ error: up.error.message }, { status: 500 });

  await sb.from("auditoria").insert({
    modulo: "Productos", accion: "RECALCULAR_COSTO",
    descripcion: `Producto ${id}: X=${b.X} D=${b.descPct}% I=${ivaPct}% IB=${b.piibbPct}% PI=${b.pivaPct}% → Total=${res.total}`,
    usuario_responsable: (user.email ?? user.id).slice(0, 150),
  });
  return Response.json({ ok: true, aviso, ...res, publico, reventa });
}
