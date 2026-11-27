// Única lógica para vincular (o desvincular) un renglón de comprobante con un producto. La usan Mapeo
// (/api/mapeo/vincular), Editar comprobante y Revisión (/api/admin/comprobantes/[id]/editar) y el alta de
// producto desde un renglón (/api/stock/nuevo). Reglas de Ly (27/11):
// - estado del renglón vinculado: MANUAL (desvinculado: PENDIENTE);
// - el alias del proveedor se crea si no existe, nunca pisa uno existente;
// - se propaga a los renglones iguales (mismo proveedor + descripción) sin producto;
// - el costo se aplica solo con confirmación previa (aplicar_costos).
// Comprobante aprobado (o con cuenta corriente aplicada): el cambio va por editar_comprobante_aprobado, que ajusta stock.
import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, any, any>;

export type VincularEntrada = {
  id_item: number;
  id_producto: number | null;
  factor_unidad?: number;
  usuario?: string;
  propagar?: boolean; // default true
  aplicar_costos?: boolean; // default false
};
export type VincularResultado =
  | { ok: true; propagados: number; costos_actualizados: number; stock: unknown[] }
  | { ok: false; error: string; status: number };

const sinColumna = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204");
const sinFuncion = (e: { code?: string }) => e.code === "42883" || e.code === "PGRST202";
const MIGRACION = "supabase/migrations/20261126_comprobante_editar_borrar.sql";

type Renglon = Record<string, unknown> & { id_item: number; id_comprobante: number; descripcion_original: string | null };

async function leerRenglones(sb: SB, ids: number[]) {
  const cols = "id_item,id_comprobante,descripcion_original,id_producto,cantidad,precio_unitario,descuento_pct,importe_total,factor_unidad,iva_pct,perc_iibb,perc_iva";
  const sel = (c: string) => sb.from("items_compra").select(c).in("id_item", ids);
  let q = await sel(cols);
  if (q.error && sinColumna(q.error)) q = await sel("id_item,id_comprobante,descripcion_original,id_producto,cantidad,precio_unitario,descuento_pct,importe_total,factor_unidad");
  return q as { data: Renglon[] | null; error: { message: string; code?: string } | null };
}

// Un renglón: aprobado → RPC (ajusta stock) y después estado MANUAL; borrador → update directo.
async function aplicarUno(sb: SB, f: Renglon, aprobado: boolean, idProducto: number | null, factor?: number): Promise<{ error?: string; status?: number; stock?: unknown[] }> {
  const estado = idProducto ? "MANUAL" : "PENDIENTE";
  const conFactor = factor && factor > 0 ? { factor_unidad: factor } : {};
  if (aprobado) {
    const fila = {
      id_item: f.id_item, cantidad: f.cantidad, precio_unitario: f.precio_unitario, descuento_pct: f.descuento_pct,
      importe_total: f.importe_total, iva_pct: f.iva_pct ?? null, perc_iibb: f.perc_iibb ?? null, perc_iva: f.perc_iva ?? null,
      id_producto: idProducto, ...conFactor,
    };
    const r = await sb.rpc("editar_comprobante_aprobado", { p_id: f.id_comprobante, p_cab: {}, p_items: [fila] });
    if (r.error) {
      if (sinFuncion(r.error)) return { error: `Para vincular en un comprobante aprobado falta correr en Supabase ${MIGRACION}. No se guardó nada.`, status: 409 };
      return { error: r.error.message, status: r.error.code === "P0001" ? 422 : 500 };
    }
    // La función deja COINCIDENCIA: se unifica a MANUAL (no toca stock ni deuda).
    if (idProducto) await sb.from("items_compra").update({ estado_coincidencia: estado }).eq("id_item", f.id_item);
    return { stock: ((r.data ?? {}) as { stock?: unknown[] }).stock ?? [] };
  }
  const { error } = await sb.from("items_compra").update({ id_producto: idProducto, estado_coincidencia: estado, ...conFactor }).eq("id_item", f.id_item);
  return error ? { error: error.message, status: 500 } : {};
}

export async function vincularRenglon(sb: SB, e: VincularEntrada): Promise<VincularResultado> {
  const idProducto = e.id_producto ?? null;
  if (idProducto !== null && !(Number.isInteger(idProducto) && idProducto > 0)) return { ok: false, error: "producto inválido", status: 400 };
  const factor = Number(e.factor_unidad);
  if (e.factor_unidad !== undefined && !(factor > 0)) return { ok: false, error: "el factor tiene que ser mayor a 0", status: 400 };

  const r = await leerRenglones(sb, [e.id_item]);
  if (r.error) return { ok: false, error: r.error.message, status: 500 };
  const f = r.data?.[0];
  if (!f) return { ok: false, error: "Ítem no encontrado", status: 404 };

  const { data: comp } = await sb.from("comprobantes_compra").select("id_proveedor,estado,cta_cte_aplicada_at").eq("id_comprobante", f.id_comprobante).maybeSingle();
  const aprobado = (c: { estado?: string | null; cta_cte_aplicada_at?: string | null } | null) => !!c && (c.estado === "APROBADO" || !!c.cta_cte_aplicada_at);

  const uno = await aplicarUno(sb, f, aprobado(comp), idProducto, e.factor_unidad !== undefined ? factor : undefined);
  if (uno.error) return { ok: false, error: uno.error, status: uno.status ?? 500 };
  const stock = [...(uno.stock ?? [])];
  if (!idProducto) return { ok: true, propagados: 0, costos_actualizados: 0, stock };

  const desc = f.descripcion_original;
  const idProv = comp?.id_proveedor as number | undefined;
  if (desc && idProv) {
    // Alias: se crea si no existe; nunca pisa uno existente.
    await sb.from("alias_producto_proveedor").upsert(
      { id_proveedor: idProv, descripcion_original: desc, id_producto: idProducto, usuario_responsable: (e.usuario || "panel").slice(0, 100) },
      { onConflict: "id_proveedor,descripcion_original", ignoreDuplicates: true },
    );
  }

  let propagados = 0;
  if (desc && idProv && e.propagar !== false) {
    // Renglones iguales del mismo proveedor, sin producto (pendientes o "para crear"; no descartados ni ignorados).
    const { data: iguales } = await sb.from("items_compra").select("id_item, comprobantes_compra!inner(id_proveedor)")
      .eq("comprobantes_compra.id_proveedor", idProv).eq("descripcion_original", desc).is("id_producto", null).neq("id_item", f.id_item)
      .or("estado_coincidencia.is.null,estado_coincidencia.not.in.(IGNORAR,DESCARTADO)");
    const ids = ((iguales ?? []) as { id_item: number }[]).map((x) => x.id_item);
    if (ids.length) {
      const rr = await leerRenglones(sb, ids);
      const comps = [...new Set((rr.data ?? []).map((x) => x.id_comprobante))];
      const { data: cs } = await sb.from("comprobantes_compra").select("id_comprobante,estado,cta_cte_aplicada_at").in("id_comprobante", comps);
      const apr = new Map(((cs ?? []) as { id_comprobante: number; estado: string | null; cta_cte_aplicada_at: string | null }[]).map((c) => [c.id_comprobante, aprobado(c)]));
      for (const x of rr.data ?? []) {
        const res = await aplicarUno(sb, x, apr.get(x.id_comprobante) ?? false, idProducto, e.factor_unidad !== undefined ? factor : undefined);
        if (!res.error) { propagados++; stock.push(...(res.stock ?? [])); }
      }
    }
  }

  // Costo: solo con confirmación previa explícita.
  let costos = 0;
  if (e.aplicar_costos === true) {
    const c = await sb.rpc("aplicar_costos_comprobantes", { p_productos: [idProducto] });
    costos = Number(c.data ?? 0) || 0;
  }
  return { ok: true, propagados, costos_actualizados: costos, stock };
}
