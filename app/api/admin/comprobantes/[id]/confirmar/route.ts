import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { descuentoGeneral, descuentoRenglones, totalCuadre } from "@/lib/comprobante-cuadre";

// Aprueba un comprobante y completa la cadena: cuenta corriente, stock y costos.
// Misma lógica que procesar-comprobante (pasos 7 a 10), pero sobre un comprobante ya cargado.

type Item = { id_item: number; id_producto: number | null; cantidad: number; factor_unidad: number; estado_coincidencia: string | null };

const EXCLUIDO_CTA = 3;

// accion_costo = "compara" en regla_impacto_proveedor: comparar contra la base y confirmar a mano (no aplicar solo).
async function costoSoloComparar(sb: Awaited<ReturnType<typeof usuarioActual>>["sb"], idProveedor: number, tipo: string) {
  const { data } = await sb.from("regla_impacto_proveedor").select("accion_costo")
    .eq("id_proveedor", idProveedor).eq("tipo_comprobante", tipo).maybeSingle();
  return data?.accion_costo === "compara";
}
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  // paso 1: confirma los datos (requeridos) y deja el comprobante CARGADO, sin ningún efecto.
  // paso 2: aplica los efectos (cuenta, stock y costo); solo sobre un comprobante ya confirmado en el paso 1.
  // Sin paso: se hacen los dos seguidos (pantallas anteriores).
  let body: { nota?: string | null; cta_cte?: boolean; stock?: boolean; paso?: 1 | 2; aplicar_costos?: boolean } = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }

  const pasos: { paso: string; ok: boolean; detalle: string }[] = [];

  const { data: comp, error: errComp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (errComp) return NextResponse.json({ error: errComp.message }, { status: 500 });
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  if (comp.estado === "APROBADO") return NextResponse.json({ error: "El comprobante ya está aprobado" }, { status: 409 });
  if (body.paso === 2 && comp.estado !== "CARGADO") {
    return NextResponse.json({ error: "Primero confirmá los datos del comprobante (paso 1): no se aplican efectos sin los requeridos completos." }, { status: 409 });
  }

  // Un borrador recién capturado tiene número provisorio y totales en cero: no se aprueba así.
  // El número es el que trae el comprobante (en una transferencia, el número de operación), nunca un ID del sistema.
  // Una transferencia se aprueba con el total, sin ítems.
  const esTransferencia = /transferencia/i.test(String(comp.tipo_comprobante ?? ""));
  if (comp.estado === "BORRADOR") {
    if (String(comp.numero_comprobante).startsWith("BORRADOR-") || /^TRANSF-/.test(String(comp.numero_comprobante))) {
      return NextResponse.json({ error: esTransferencia ? "Completá el número de operación de la transferencia antes de aprobar" : "Completá el número del comprobante antes de aprobar" }, { status: 422 });
    }
    if (!(Number(comp.total_comprobante) > 0)) {
      return NextResponse.json({ error: "Completá el total del comprobante antes de aprobar" }, { status: 422 });
    }
    const aCargado = await sb.from("comprobantes_compra").update({ estado: "CARGADO" }).eq("id_comprobante", idComp);
    if (aCargado.error) return NextResponse.json({ error: aCargado.error.message }, { status: 500 });
  }

  // Paso 1 terminado: requeridos completos (proveedor, fecha, tipo, número, fecha del comprobante y total). Sin efectos.
  if (body.paso === 1) {
    const faltan = [
      !comp.id_proveedor && "proveedor", !comp.tipo_comprobante && "tipo", !comp.fecha_comprobante && "fecha del comprobante",
      (!comp.numero_comprobante || /^(BORRADOR|TRANSF)-/.test(String(comp.numero_comprobante))) && "número", !(Number(comp.total_comprobante) > 0) && "total",
    ].filter(Boolean);
    if (faltan.length) return NextResponse.json({ error: `Faltan requeridos: ${faltan.join(", ")}. No se puede avanzar.` }, { status: 422 });
    await sb.from("auditoria").insert({ modulo: "COMPRAS", accion: "CONFIRMAR_DATOS", descripcion: `Comprobante ${comp.numero_comprobante} (id ${idComp}): datos confirmados (paso 1)`, usuario_responsable: (nombre || user.email || "admin").slice(0, 150) });
    return NextResponse.json({ ok: true, paso: 1, estado: "CARGADO" });
  }

  // Cuadre: subtotal − descuento general + IVA + percepciones = total (las transferencias no llevan desglose).
  if (!esTransferencia) {
    let general = 0;
    if (comp.descuento != null) {
      const dtos = await sb.from("items_compra").select("cantidad,precio_unitario,descuento_pct").eq("id_comprobante", idComp);
      if (dtos.error) return NextResponse.json({ error: dtos.error.message }, { status: 500 });
      general = descuentoGeneral(comp.descuento, descuentoRenglones(dtos.data ?? []));
    }
    const calc = totalCuadre({
      subtotal: Number(comp.subtotal), descuentoGeneral: general, iva: Number(comp.total_iva),
      percepciones: Number(comp.perc_iibb ?? 0) + Number(comp.perc_iva ?? 0),
    });
    if (Math.abs(calc - Number(comp.total_comprobante)) > 1) {
      return NextResponse.json({ error: "No cuadra: subtotal − descuento general + IVA + percepciones no es igual al total. Guardá los importes y revisalos." }, { status: 422 });
    }
  }

  const { data: sinVincular } = await sb.from("items_compra").select("id_item")
    .eq("id_comprobante", idComp).is("id_producto", null)
    .not("estado_coincidencia", "in", '("CREAR_NUEVO","IGNORAR","DESCARTADO")').limit(1);
  if (sinVincular && sinVincular.length > 0) {
    return NextResponse.json({ error: "El comprobante todavía tiene ítems sin vincular" }, { status: 422 });
  }

  const cta = body.cta_cte ?? comp.imputa_cta_cte;
  const stock = body.stock ?? comp.imputa_stock;

  // 1) Aprobar (en esta base resolver_comprobante también imputa la cuenta corriente).
  const apr = await sb.rpc("resolver_comprobante", {
    p_id: idComp, p_accion: "APROBAR", p_nota: (body.nota ?? "Aprobado desde la revisión") || null,
    p_cta_cte: cta, p_stock: stock,
    // El costo solo se aplica con confirmación previa explícita (aplicar_costos: true). Por defecto NO.
    p_costo: body.aplicar_costos === true,
  });
  if (apr.error) return NextResponse.json({ error: apr.error.message }, { status: 500 });
  pasos.push({ paso: "aprobar", ok: true, detalle: "APROBADO" });

  const { data: flags } = await sb.from("comprobantes_compra").select("imputa_cta_cte,imputa_stock,cta_cte_aplicada_at,total_comprobante,tipo_comprobante").eq("id_comprobante", idComp).single();

  // 2) Cuenta corriente: sólo si quedó pendiente.
  if (!flags?.imputa_cta_cte) pasos.push({ paso: "cuenta_corriente", ok: true, detalle: "No imputa a cuenta corriente." });
  else if (comp.id_proveedor === EXCLUIDO_CTA) pasos.push({ paso: "cuenta_corriente", ok: true, detalle: "Proveedor excluido (3)." });
  else if (flags.cta_cte_aplicada_at) pasos.push({ paso: "cuenta_corriente", ok: true, detalle: "Ya imputado al aprobar." });
  else {
    // Solo este comprobante: la simulación global contaba otros pendientes y nunca coincidía.
    const sim = await sb.rpc("aplicar_cta_cte", { p_simular: true, p_id_comprobante: idComp });
    const r = (sim.data ?? {}) as { comprobantes?: number; ya_estaban?: number; deuda_neta?: number };
    // El signo sale de la base (regla del proveedor o tipos_comprobante.movimiento): debe +1, haber -1.
    const sg = await sb.rpc("signo_cta_cte_comprobante", { p_id_proveedor: comp.id_proveedor, p_tipo: flags.tipo_comprobante });
    const esperado = Number(sg.data ?? 0) * Number(flags.total_comprobante);
    const coincide = Number(r.comprobantes) === 1 && Number(r.ya_estaban) === 0 && Math.abs(Number(r.deuda_neta) - esperado) <= 0.005;
    if (sim.error) pasos.push({ paso: "cuenta_corriente", ok: false, detalle: sim.error.message });
    else if (!coincide) pasos.push({ paso: "cuenta_corriente", ok: false, detalle: "No coincide la simulación: queda pendiente de aplicar." });
    else {
      const real = await sb.rpc("aplicar_cta_cte", { p_simular: false, p_id_comprobante: idComp });
      pasos.push({ paso: "cuenta_corriente", ok: !real.error, detalle: real.error?.message ?? "Imputado." });
    }
  }

  // 3) Stock por ítem, con la marca para no ingresar dos veces.
  if (!flags?.imputa_stock) pasos.push({ paso: "stock", ok: true, detalle: "No imputa a stock." });
  else {
    const { data: items } = await sb.from("items_compra").select("id_item,id_producto,cantidad,factor_unidad,estado_coincidencia")
      .eq("id_comprobante", idComp);
    for (const f of (items ?? []) as Item[]) {
      if (!f.id_producto || DESCARTADOS.includes(f.estado_coincidencia ?? "")) continue;
      const marca = `comprobante:${idComp}:item:${f.id_item}`;
      const [mov, espera] = await Promise.all([
        sb.from("movimientos_stock").select("id_movimiento").eq("referencia_id", marca).limit(1),
        supabaseAdmin().from("ingresos_sin_confirmar").select("id").eq("nota", marca).limit(1),
      ]);
      if (mov.data?.length || espera.data?.length) { pasos.push({ paso: "stock", ok: true, detalle: `${marca}: ya ingresado.` }); continue; }
      const cant = Number(f.cantidad) * Number(f.factor_unidad || 1);
      const r = await sb.rpc("ingresar_mercaderia", { p_id_producto: f.id_producto, p_cantidad: cant, p_nota: marca });
      pasos.push({ paso: "stock", ok: !r.error, detalle: r.error ? `${marca}: ${r.error.message}` : `${marca}: +${cant}` });
    }
  }

  // 4) Costos del comprobante.
  const { data: itemsProd } = await sb.from("items_compra").select("id_producto").eq("id_comprobante", idComp);
  const ids = [...new Set((itemsProd ?? []).map((i) => i.id_producto).filter((x): x is number => !!x))];
  if (String(flags?.tipo_comprobante).startsWith("NOTA_")) pasos.push({ paso: "costos", ok: true, detalle: "Las notas no actualizan costos." });
  else if (ids.length && await costoSoloComparar(sb, comp.id_proveedor, String(flags?.tipo_comprobante))) {
    // Regla del proveedor "comparar": el costo no se aplica solo; se confirma en el panel renglón por renglón.
    pasos.push({ paso: "costos", ok: true, detalle: `${ids.length} productos con costo para comparar y confirmar en el panel (botón Actualizar por renglón).` });
  } else if (body.aplicar_costos !== true) pasos.push({ paso: "costos", ok: true, detalle: "Costos no aplicados: falta confirmación explícita." });
  else if (ids.length) {
    const r = await sb.rpc("aplicar_costos_comprobantes", { p_productos: ids });
    pasos.push({ paso: "costos", ok: !r.error, detalle: r.error?.message ?? `${r.data} costos actualizados de ${ids.length} productos.` });
  }

  await sb.from("auditoria").insert({
    modulo: "COMPRAS", accion: "APROBAR_COMPROBANTE",
    descripcion: `Comprobante ${comp.numero_comprobante} (id ${idComp}) aprobado desde la revisión`,
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
    datos_anteriores: { estado: comp.estado },
    datos_nuevos: { estado: "APROBADO", cta_cte: cta, stock, pasos },
  });

  const conError = pasos.some((p) => !p.ok);
  return NextResponse.json({ ok: !conError, pasos }, { status: conError ? 207 : 200 });
}
