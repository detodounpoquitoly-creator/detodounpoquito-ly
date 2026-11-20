import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { calcular, IVA_DEFAULT, precioConMargen } from "@/lib/calculos-costos";
import { costoFraccion, margenSugerido, precioReventaCentena } from "@/lib/reglas-precios";

// Recalcula el Total (Y) con la fórmula única y lo escribe en precios.costo_unitario.
// POST { id_producto, X, descPct, ivaPct, piibbPct, pivaPct }  →  graba Y.
// POST { simular: true, ... } → solo devuelve el cálculo, no escribe.
// Margen FUENTE ÚNICA: margenes_categoria (nunca precios.margen_publico).
// Si el producto tiene hijos (id_producto_padre), los recalcula desde el Total del padre (Y/contenido×fracción).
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

  const sb = supabaseAdmin();
  const ahora = new Date().toISOString();
  let aviso = "";
  const guardarBase = await sb.from("productos").update({ costo_base: Number(b.X) || 0, iva_pct: ivaPct }).eq("id_producto", id);
  if (guardarBase.error?.code === "42703" || guardarBase.error?.code === "PGRST204") {
    aviso = " (falta la migración costo_base/iva_pct)";
  }

  const [{ data: prod }, { data: mg }, { data: pr }] = await Promise.all([
    sb.from("productos").select("categoria,es_fraccion,tipo_fraccion,cantidad_fraccion").eq("id_producto", id).single(),
    sb.from("margenes_categoria").select("categoria,presentacion,margen"),
    sb.from("precios").select("precio_publico,precio_reventa").eq("id_producto", id).maybeSingle(),
  ]);
  const margenes = mg ?? [];
  const m = prod ? margenSugerido(margenes, {
    categoria: prod.categoria, es_fraccion: !!prod.es_fraccion,
    tipo_fraccion: prod.tipo_fraccion, cantidad_fraccion: prod.cantidad_fraccion,
  }) : null;
  const publico = m != null ? precioConMargen(res.total, m) : (pr?.precio_publico ?? 0);
  const reventa = m != null ? precioReventaCentena(publico, prod?.categoria) : (pr?.precio_reventa ?? 0);
  const up = await sb.from("precios").update({
    costo_unitario: res.total, precio_publico: publico, precio_reventa: reventa, fecha_actualizacion: ahora,
  }).eq("id_producto", id);
  if (up.error) return Response.json({ error: up.error.message }, { status: 500 });

  // Hijos: el costo del hijo es el Total del padre prorrateado (regla de Ly). Sin margen, se conserva el precio.
  let hijos = 0;
  if (prod && Number(prod.cantidad_fraccion) > 0) {
    const { data: hs } = await sb.from("productos")
      .select("id_producto,categoria,tipo_fraccion,cantidad_fraccion")
      .eq("id_producto_padre", id);
    for (const h of hs ?? []) {
      const c = costoFraccion(res.total, prod.cantidad_fraccion, Number(h.cantidad_fraccion));
      if (!(c > 0)) continue;
      const mh = margenSugerido(margenes, { categoria: h.categoria, es_fraccion: true, tipo_fraccion: h.tipo_fraccion, cantidad_fraccion: h.cantidad_fraccion });
      const ph = mh != null ? precioConMargen(c, mh) : null;
      const rh = ph != null ? precioReventaCentena(ph, h.categoria) : null;
      await sb.from("productos").update({ costo_base: c }).eq("id_producto", h.id_producto);
      await sb.from("precios").update({
        costo_unitario: c,
        ...(ph != null ? { precio_publico: ph } : {}),
        ...(rh != null ? { precio_reventa: rh } : {}),
        fecha_actualizacion: ahora,
      }).eq("id_producto", h.id_producto);
      hijos++;
    }
  }

  await sb.from("auditoria").insert({
    modulo: "Productos", accion: "RECALCULAR_COSTO",
    descripcion: `Producto ${id}: X=${b.X} D=${b.descPct}% I=${ivaPct}% IB=${b.piibbPct}% PI=${b.pivaPct}% → Total=${res.total} · hijos=${hijos}`,
    usuario_responsable: (user.email ?? user.id).slice(0, 150),
  });
  return Response.json({ ok: true, aviso, ...res, publico, reventa, hijos });
}
