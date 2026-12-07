import type { SupabaseClient } from "@supabase/supabase-js";
import { calcular, costoReceta, costosHijo, ivaDeProducto, IVA_DEFAULT, precioConMargen } from "@/lib/calculos-costos";
import { aCentena, envaseDe, esQuimico, IDS_ENVASES, margenSugerido, precioReventaCentena, type MargenCategoria } from "@/lib/reglas-precios";

// Precio público y reventa de un producto con su Total Y. Químicos fraccionados: el envase (bidón en 5 L, botella más cara en el
// resto) se suma al final del público, sin margen extra y a la centena; la reventa es el 93 % del precio público (con envase), a la centena.
export function preciosDe(total: number, margen: number | null, categoria: string | null | undefined, esFraccion: boolean, cantidad: number | null | undefined, envases: Record<number, number>) {
  if (margen == null) return null;
  const sinEnvase = precioConMargen(total, margen);
  const envase = esFraccion && esQuimico(categoria) ? envaseDe(categoria, Number(cantidad), envases) : 0;
  const publico = envase > 0 ? aCentena(total * (1 + margen / 100) + envase) : sinEnvase;
  return { publico, reventa: precioReventaCentena(publico, categoria) };
}

// Hijos de un producto con sus condiciones de costo. Las columnas de los descuentos 02/03 son nuevas: si la migración todavía
// no corrió, se reintenta sin ellas (la propagación no se rompe).
async function dependientesDe(sb: SupabaseClient, cols: string, campo: string, id: number): Promise<Record<string, unknown>[]> {
  const q = (c: string) => sb.from("productos").select(c).eq(campo, id) as unknown as PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>;
  let r = await q(`${cols},descuento_02_pct,descuento_03_pct`);
  if (r.error) r = await q(cols);
  return (r.data ?? []) as Record<string, unknown>[];
}

// Propaga el costo de `idBase` a sus dependientes, con UNA sola definición (costo base limpio en productos.costo_base y Total Y en
// precios.costo_unitario): hijos (padre → costo base del padre ÷ contenido × cantidad) y recetas (receta_id_producto → un porcentaje
// O una cantidad del costo base del producto base). Cada dependiente usa sus propias condiciones (descuento, IVA, percepciones).
export async function propagarCosto(sb: SupabaseClient, idBase: number, ahora: string, margenes: MargenCategoria[], envases: Record<number, number>, nivel = 0, conPrecios = true): Promise<number> {
  if (nivel > 3) return 0;
  const { data: base } = await sb.from("productos").select("costo_base,cantidad_fraccion").eq("id_producto", idBase).single();
  if (!base || !(Number(base.costo_base) > 0)) return 0;
  const cols = "id_producto,categoria,es_fraccion,tipo_fraccion,cantidad_fraccion,descuento_pct,iva_pct,tiene_iva,percepcion_pct,retencion_pct";
  const hijosDb = await dependientesDe(sb, cols, "id_producto_padre", idBase);
  // Recetas: columnas de la migración 20261125_receta_costo.sql; si todavía no existe, no hay recetas que propagar.
  const rec = await sb.from("productos").select(cols + ",receta_pct,receta_cantidad").eq("receta_id_producto", idBase);
  const hijos = hijosDb;
  const recetas = (rec.error ? [] : (rec.data ?? [])) as unknown as Record<string, unknown>[];
  type Fila = Record<string, unknown>;
  let n = 0;
  for (const [h, porReceta] of [...hijos.map((x): [Fila, boolean] => [x, false]), ...recetas.map((x): [Fila, boolean] => [x, true])]) {
    let x = 0;
    if (porReceta) {
      x = costoReceta(base.costo_base, { pct: h.receta_pct, cantidad: h.receta_cantidad });
    } else {
      x = costosHijo({ costo_base: base.costo_base }, base.cantidad_fraccion, h.cantidad_fraccion).costo_base;
    }
    if (!(x > 0)) continue;
    const total = calcular({ X: x, descPct: Number(h.descuento_pct) || 0,
      desc2Pct: Number(h.descuento_02_pct) || 0, desc3Pct: Number(h.descuento_03_pct) || 0,
      ivaPct: ivaDeProducto(h), piibbPct: Number(h.percepcion_pct) || 0, pivaPct: Number(h.retencion_pct) || 0 }).total;
    const m = margenSugerido(margenes, { categoria: String(h.categoria), es_fraccion: true, tipo_fraccion: (h.tipo_fraccion as string | null) ?? null, cantidad_fraccion: Number(h.cantidad_fraccion) });
    const pr = preciosDe(total, m, h.categoria as string, true, Number(h.cantidad_fraccion), envases);
    await sb.from("productos").update({ costo_base: x }).eq("id_producto", h.id_producto as number);
    if (conPrecios) {
      await sb.from("precios").update({
        costo_unitario: total, ...(pr ? { precio_publico: pr.publico, precio_reventa: pr.reventa } : {}), fecha_actualizacion: ahora,
      }).eq("id_producto", h.id_producto as number);
    } else {
      // Sin recalcular precios (edición de formulario, cambio de cantidad, importación de lista): se conserva el precio cargado y solo se actualizan el Total Y y los márgenes guardados.
      const { data: pa } = await sb.from("precios").select("precio_publico,precio_reventa").eq("id_producto", h.id_producto as number).maybeSingle();
      const mg = (v: unknown) => (Number(v) > 0 && total > 0 && Math.abs((Number(v) - total) / total * 100) < 1000 ? Math.round((Number(v) - total) / total * 10000) / 100 : null);
      await sb.from("precios").update({
        costo_unitario: total, ...(mg(pa?.precio_publico) != null ? { margen_publico: mg(pa?.precio_publico) } : {}), ...(mg(pa?.precio_reventa) != null ? { margen_reventa: mg(pa?.precio_reventa) } : {}), fecha_actualizacion: ahora,
      }).eq("id_producto", h.id_producto as number);
    }
    n += 1 + await propagarCosto(sb, h.id_producto as number, ahora, margenes, envases, nivel + 1, conPrecios);
  }
  return n;
}

// Fórmula única del costo (regla de Ly): X = costo base (sin descuento, IVA ni percepciones).
// Total (Y) = X × (1 − descuento + IVA + percepciones). El margen sale SOLO de margenes_categoria.
// Escribe: productos.costo_base / iva_pct, precios.costo_unitario (Y), precio público y reventa, y recalcula los hijos.
export type EntradaCosto = { X: number; descPct: number; desc2Pct?: number; desc3Pct?: number; ivaPct?: number | null; piibbPct: number; pivaPct: number };

// Propaga el costo de un producto a sus dependientes SIN tocar precios (los hijos y recetas conservan el precio cargado; se actualizan el costo base,
// el Total Y y los márgenes guardados). Si el producto es un hijo, se recalcula desde su padre (por ejemplo al cambiar su cantidad).
// Lo usan las pantallas que no cambian el costo del producto en sí: formulario de edición, cambio de cantidad e importación de listas.
// Con conPrecios = true también recalcula los precios con el margen de la categoría.
export async function propagarDependientes(sb: SupabaseClient, id: number, conPrecios = false): Promise<number> {
  const ahora = new Date().toISOString();
  const [{ data: mg }, { data: pe }, { data: yo }] = await Promise.all([
    sb.from("margenes_categoria").select("categoria,presentacion,margen"),
    sb.from("precios").select("id_producto,costo_unitario").in("id_producto", IDS_ENVASES),
    sb.from("productos").select("id_producto_padre").eq("id_producto", id).maybeSingle(),
  ]);
  const margenes = (mg ?? []) as unknown as MargenCategoria[];
  const envases = Object.fromEntries((pe ?? []).map((x) => [x.id_producto as number, Number(x.costo_unitario) || 0]));
  let n = await propagarCosto(sb, id, ahora, margenes, envases, 0, conPrecios);
  const padre = Number((yo as { id_producto_padre?: number | null } | null)?.id_producto_padre);
  if (padre > 0) n += await propagarCosto(sb, padre, ahora, margenes, envases, 0, conPrecios);
  return n;
}

export async function recalcularCosto(sb: SupabaseClient, id: number, e: EntradaCosto, usuario: string) {
  const ivaPct = e.ivaPct == null || Number.isNaN(Number(e.ivaPct)) ? IVA_DEFAULT : Number(e.ivaPct);
  const res = calcular({ X: Number(e.X) || 0, descPct: Number(e.descPct) || 0, desc2Pct: Number(e.desc2Pct) || 0, desc3Pct: Number(e.desc3Pct) || 0,
    ivaPct, piibbPct: Number(e.piibbPct) || 0, pivaPct: Number(e.pivaPct) || 0 });
  const ahora = new Date().toISOString();
  let aviso = "";
  // Se guardan TODOS los componentes (costo base, descuentos, IVA y percepciones): el Total se calcula con ellos y la vista
  // muestra sus importes. Si no se guardaran, cada edición pisaría a la anterior y los importes quedarían en cero.
  const componentes = {
    costo_base: Number(e.X) || 0, iva_pct: ivaPct,
    descuento_pct: Number(e.descPct) || 0, percepcion_pct: Number(e.piibbPct) || 0, retencion_pct: Number(e.pivaPct) || 0,
  };
  let guardarBase = await sb.from("productos").update({
    ...componentes, descuento_02_pct: Number(e.desc2Pct) || 0, descuento_03_pct: Number(e.desc3Pct) || 0,
  }).eq("id_producto", id);
  if (guardarBase.error?.code === "42703" || guardarBase.error?.code === "PGRST204") {
    guardarBase = await sb.from("productos").update(componentes).eq("id_producto", id);
    aviso = " (falta la migración costo_base/iva_pct)";
  }

  const [{ data: prod }, { data: mg }, { data: pr }] = await Promise.all([
    sb.from("productos").select("categoria,es_fraccion,tipo_fraccion,cantidad_fraccion").eq("id_producto", id).single(),
    sb.from("margenes_categoria").select("categoria,presentacion,margen"),
    sb.from("precios").select("precio_publico,precio_reventa").eq("id_producto", id).maybeSingle(),
  ]);
  const margenes = mg ?? [];
  const { data: pe } = await sb.from("precios").select("id_producto,costo_unitario").in("id_producto", IDS_ENVASES);
  const envases = Object.fromEntries((pe ?? []).map((x) => [x.id_producto as number, Number(x.costo_unitario) || 0]));
  const m = prod ? margenSugerido(margenes, {
    categoria: prod.categoria, es_fraccion: !!prod.es_fraccion,
    tipo_fraccion: prod.tipo_fraccion, cantidad_fraccion: prod.cantidad_fraccion,
  }) : null;
  const precios = prod ? preciosDe(res.total, m, prod.categoria, !!prod.es_fraccion, prod.cantidad_fraccion, envases) : null;
  const publico = precios ? precios.publico : (pr?.precio_publico ?? 0);
  const reventa = precios ? precios.reventa : (pr?.precio_reventa ?? 0);
  const up = await sb.from("precios").update({
    costo_unitario: res.total, precio_publico: publico, precio_reventa: reventa, fecha_actualizacion: ahora,
  }).eq("id_producto", id);
  if (up.error) return { error: up.error.message as string };

  // Dependientes (hijos y recetas): costo base limpio + Total Y, cada uno con sus condiciones. Sin margen se conserva el precio.
  const hijos = await propagarCosto(sb, id, ahora, margenes, envases);

  await sb.from("auditoria").insert({
    modulo: "Productos", accion: "RECALCULAR_COSTO",
    descripcion: `Producto ${id}: X=${e.X} D=${e.descPct}% I=${ivaPct}% IB=${e.piibbPct}% PI=${e.pivaPct}% → Total=${res.total} · hijos=${hijos}`,
    usuario_responsable: usuario.slice(0, 150),
  });
  return { ok: true as const, aviso, ...res, publico, reventa, hijos, publicoAnterior: pr?.precio_publico ?? null };
}
