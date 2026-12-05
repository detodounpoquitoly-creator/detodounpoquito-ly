// Servidor: vista previa de precios del Modo Control. Usa las MISMAS funciones que el recálculo real
// (lib/calculos-costos, lib/recalcular-costo, lib/reglas-precios). No escribe nada.
// El margen se usa para calcular, pero NUNCA se devuelve: el Modo Control muestra solo precios resultantes.
import type { SupabaseClient } from "@supabase/supabase-js";
import { calcular } from "@/lib/calculos-costos";
import { preciosDe } from "@/lib/recalcular-costo";
import { IDS_ENVASES, margenSugerido, type MargenCategoria } from "@/lib/reglas-precios";
import type { EntradaCosto } from "@/lib/modos-panel";

export async function simularControl(sb: SupabaseClient, id: number, e: EntradaCosto) {
  const total = calcular({ X: e.X, descPct: e.descPct, ivaPct: e.ivaPct, piibbPct: e.piibbPct, pivaPct: e.pivaPct }).total;
  const { data: prod } = await sb.from("productos").select("categoria,es_fraccion,tipo_fraccion,cantidad_fraccion").eq("id_producto", id).maybeSingle();
  if (!prod) return null;
  const { data: mg } = await sb.from("margenes_categoria").select("categoria,presentacion,margen");
  const { data: pe } = await sb.from("precios").select("id_producto,costo_unitario").in("id_producto", IDS_ENVASES);
  const envases = Object.fromEntries((pe ?? []).map((x) => [x.id_producto as number, Number(x.costo_unitario) || 0]));
  const margen = margenSugerido((mg ?? []) as MargenCategoria[], {
    categoria: prod.categoria, es_fraccion: !!prod.es_fraccion, tipo_fraccion: prod.tipo_fraccion, cantidad_fraccion: prod.cantidad_fraccion,
  });
  const precios = preciosDe(total, margen, prod.categoria, !!prod.es_fraccion, prod.cantidad_fraccion, envases);
  return { total, publico: precios?.publico ?? null, reventa: precios?.reventa ?? null };
}
