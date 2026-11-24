import type { SupabaseClient } from "@supabase/supabase-js";
import { calcular, IVA_DEFAULT, precioConMargen } from "@/lib/calculos-costos";
import { costoFraccion, margenSugerido, precioReventaCentena } from "@/lib/reglas-precios";

// Fórmula única del costo (regla de Ly): X = costo base (sin descuento, IVA ni percepciones).
// Total (Y) = X × (1 − descuento + IVA + percepciones). El margen sale SOLO de margenes_categoria.
// Escribe: productos.costo_base / iva_pct, precios.costo_unitario (Y), precio público y reventa, y recalcula los hijos.
export type EntradaCosto = { X: number; descPct: number; ivaPct?: number | null; piibbPct: number; pivaPct: number };

export async function recalcularCosto(sb: SupabaseClient, id: number, e: EntradaCosto, usuario: string) {
  const ivaPct = e.ivaPct == null || Number.isNaN(Number(e.ivaPct)) ? IVA_DEFAULT : Number(e.ivaPct);
  const res = calcular({ X: Number(e.X) || 0, descPct: Number(e.descPct) || 0, ivaPct, piibbPct: Number(e.piibbPct) || 0, pivaPct: Number(e.pivaPct) || 0 });
  const ahora = new Date().toISOString();
  let aviso = "";
  // Se guardan TODOS los componentes (costo base, descuento, IVA y percepciones): el Total se calcula con ellos y la vista
  // muestra sus importes. Si no se guardaran, cada edición pisaría a la anterior y los importes quedarían en cero.
  const guardarBase = await sb.from("productos").update({
    costo_base: Number(e.X) || 0, iva_pct: ivaPct,
    descuento_pct: Number(e.descPct) || 0, percepcion_pct: Number(e.piibbPct) || 0, retencion_pct: Number(e.pivaPct) || 0,
  }).eq("id_producto", id);
  if (guardarBase.error?.code === "42703" || guardarBase.error?.code === "PGRST204") aviso = " (falta la migración costo_base/iva_pct)";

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
  if (up.error) return { error: up.error.message as string };

  // Hijos: el costo del hijo es el Total del padre prorrateado (regla de Ly). Sin margen, se conserva el precio.
  let hijos = 0;
  if (prod && Number(prod.cantidad_fraccion) > 0) {
    const { data: hs } = await sb.from("productos").select("id_producto,categoria,tipo_fraccion,cantidad_fraccion").eq("id_producto_padre", id);
    for (const h of hs ?? []) {
      const c = costoFraccion(res.total, prod.cantidad_fraccion, Number(h.cantidad_fraccion));
      if (!(c > 0)) continue;
      const mh = margenSugerido(margenes, { categoria: h.categoria, es_fraccion: true, tipo_fraccion: h.tipo_fraccion, cantidad_fraccion: h.cantidad_fraccion });
      const ph = mh != null ? precioConMargen(c, mh) : null;
      const rh = ph != null ? precioReventaCentena(ph, h.categoria) : null;
      await sb.from("productos").update({ costo_base: c }).eq("id_producto", h.id_producto);
      await sb.from("precios").update({
        costo_unitario: c, ...(ph != null ? { precio_publico: ph } : {}), ...(rh != null ? { precio_reventa: rh } : {}), fecha_actualizacion: ahora,
      }).eq("id_producto", h.id_producto);
      hijos++;
    }
  }

  await sb.from("auditoria").insert({
    modulo: "Productos", accion: "RECALCULAR_COSTO",
    descripcion: `Producto ${id}: X=${e.X} D=${e.descPct}% I=${ivaPct}% IB=${e.piibbPct}% PI=${e.pivaPct}% → Total=${res.total} · hijos=${hijos}`,
    usuario_responsable: usuario.slice(0, 150),
  });
  return { ok: true as const, aviso, ...res, publico, reventa, hijos, publicoAnterior: pr?.precio_publico ?? null };
}
