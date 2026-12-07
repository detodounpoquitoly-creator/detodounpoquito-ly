import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { descuentoGeneral, descuentoRenglones, totalCuadre } from "@/lib/comprobante-cuadre";
import { previaCostos, renglonesConCosto, type RenglonCosto } from "@/lib/previa-costos";

// Aprobar único (paso 3): todos los botones de aprobar llegan acá y la única función que aplica efectos es
// aprobar_comprobante (supabase/migrations/20261208_efectos_editables.sql).
//   aprobar = true (SÍ): cuenta corriente + stock (marca comprobante:<id>:item:<id>) + costo, según
//                        regla_impacto_proveedor.accion_* del proveedor + tipo (valor por defecto).
//                        `efectos: { ctaCte, stock, costo }` permite cambiarlos por comprobante; el signo
//                        (suma/resta) sigue saliendo de la regla (sin regla: comprobante suma, nota/recibo resta).
//   aprobar = false (NO): queda en REVISAR, sin ningún efecto.
// Sin efectos: paso 1 (confirma los requeridos, deja CARGADO) y previa_costos (qué costos cambiarían).

const MIGRACION = "supabase/migrations/20261208_efectos_editables.sql";
const sinFuncion = (e: { code?: string } | null) => !!e && (e.code === "PGRST202" || e.code === "42883");
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];
type Item = { id_item: number; id_producto: number | null; estado_coincidencia: string | null };
type Resultado = {
  estado?: string; regla?: boolean; accion_cta_cte?: string; accion_stock?: string; accion_costo?: string;
  cta_cte?: { comprobantes?: number; ya_estaban?: number; omitidos?: unknown[] } | null;
  stock_aplicados?: number; stock_ya_estaban?: number; costos_aplicados?: number; bajas?: unknown[];
};

// Detalle legible de lo que hizo la función (la pantalla muestra pasos[].detalle).
function pasosDe(r: Resultado) {
  const pasos: { paso: string; ok: boolean; detalle: string }[] = [{ paso: "aprobar", ok: true, detalle: "APROBADO" }];
  if (!r.regla) pasos.push({ paso: "regla", ok: true, detalle: "Sin regla del proveedor para este tipo: sin efectos." });
  pasos.push({
    paso: "cuenta_corriente", ok: true,
    detalle: r.accion_cta_cte === "sin_accion" || !r.accion_cta_cte ? "No imputa a cuenta corriente."
      : r.cta_cte?.comprobantes ? `Imputado (${r.accion_cta_cte}).` : r.cta_cte?.ya_estaban ? "Ya estaba imputado." : "Sin movimiento de cuenta corriente.",
  });
  pasos.push({
    paso: "stock", ok: true,
    detalle: r.accion_stock === "sin_accion" || !r.accion_stock ? "No mueve stock."
      : `Stock (${r.accion_stock}): ${r.stock_aplicados ?? 0} renglón(es)${r.stock_ya_estaban ? `, ${r.stock_ya_estaban} ya estaban` : ""}.`,
  });
  const bajas = r.bajas?.length ?? 0;
  pasos.push({
    paso: "costos", ok: true,
    detalle: r.accion_costo !== "suma" ? "No aplica costos."
      : `${r.costos_aplicados ?? 0} costos actualizados (suben o eran nuevos).${bajas ? ` ${bajas} bajan: decidí en el panel (Actualizar por renglón).` : ""}`,
  });
  return pasos;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  let body: { aprobar?: boolean; nota?: string | null; paso?: 1; previa_costos?: boolean; efectos?: { ctaCte?: boolean; stock?: boolean; costo?: boolean } } = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }
  const nota = (body.nota ?? "").trim() || null;
  // Efectos elegidos a mano en la pantalla (arrancan con la regla del proveedor, se pueden cambiar).
  const efectosIn = body.efectos && typeof body.efectos === "object" ? body.efectos : null;

  const { data: comp, error: errComp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (errComp) return NextResponse.json({ error: errComp.message }, { status: 500 });
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  if (comp.estado === "APROBADO") return NextResponse.json({ error: "El comprobante ya está aprobado" }, { status: 409 });

  const rpcAprobar = async (aprobar: boolean, acciones?: { cta: string; stock: string; costo: string }) => {
    const r = acciones
      ? await sb.rpc("aprobar_comprobante", {
          p_id: idComp, p_aprobar: aprobar, p_nota: nota,
          p_cta: acciones.cta, p_stock: acciones.stock, p_costo: acciones.costo,
        })
      : await sb.rpc("aprobar_comprobante", { p_id: idComp, p_aprobar: aprobar, p_nota: nota });
    if (!r.error) return { data: (r.data ?? {}) as Resultado };
    if (sinFuncion(r.error)) return { res: NextResponse.json({ error: `Para aprobar falta correr en Supabase ${MIGRACION}. No se aplicó nada.` }, { status: 409 }) };
    if (r.error.code === "P0001") return { res: NextResponse.json({ error: `${r.error.message.replace(/\.$/, "")}. No se aplicó nada.` }, { status: 422 }) };
    return { res: NextResponse.json({ error: r.error.message }, { status: 500 }) };
  };

  // NO: sin efectos.
  if (body.aprobar === false) {
    const r = await rpcAprobar(false);
    if (r.res) return r.res;
    return NextResponse.json({ ok: true, estado: "REVISAR", pasos: [{ paso: "aprobar", ok: true, detalle: "Aprobar = NO: sin efectos." }] });
  }

  // Efectos: la regla del proveedor + tipo es el valor por defecto; la pantalla puede cambiarlos por comprobante.
  const regla = await sb.from("regla_impacto_proveedor").select("accion_cta_cte,accion_stock,accion_costo")
    .eq("id_proveedor", comp.id_proveedor).eq("tipo_comprobante", comp.tipo_comprobante).maybeSingle();
  if (regla.error) return NextResponse.json({ error: regla.error.message }, { status: 500 });
  const reglaCta = String(regla.data?.accion_cta_cte ?? "");
  const reglaStock = String(regla.data?.accion_stock ?? "");
  const reglaCosto = String(regla.data?.accion_costo ?? "");
  // Sin regla y tildado a mano: comprobante suma; nota de crédito o recibo restan (igual criterio que la vista de saldo).
  const signoDe = (t: string) => (/NOTA_CREDITO|RECIBO/i.test(t) ? "resta" : "suma");
  const tipoComp = String(comp.tipo_comprobante ?? "");
  const accionElegida = (elegido: boolean | undefined, reglaAccion: string) =>
    elegido === false ? "sin_accion" : ["suma", "resta"].includes(reglaAccion) ? reglaAccion : signoDe(tipoComp);
  const accionCta = efectosIn ? accionElegida(efectosIn.ctaCte, reglaCta) : reglaCta;
  const accionStock = efectosIn ? accionElegida(efectosIn.stock, reglaStock) : reglaStock;
  const accionCosto = efectosIn ? (efectosIn.costo === false ? "sin_accion" : "suma") : reglaCosto;
  const cta = ["suma", "resta"].includes(accionCta);
  const stock = ["suma", "resta"].includes(accionStock);
  const costo = accionCosto === "suma";
  const faltaTotal = cta && !(Number(comp.total_comprobante) > 0);
  const esTransferencia = /transferencia/i.test(String(comp.tipo_comprobante ?? ""));
  const numeroProvisorio = !comp.numero_comprobante || /^(BORRADOR|TRANSF)-/.test(String(comp.numero_comprobante));

  if (comp.estado === "BORRADOR") {
    if (numeroProvisorio) {
      return NextResponse.json({ error: esTransferencia ? "Completá el número de operación de la transferencia antes de aprobar" : "Completá el número del comprobante antes de aprobar" }, { status: 422 });
    }
    if (faltaTotal) return NextResponse.json({ error: "Completá el total del comprobante antes de aprobar" }, { status: 422 });
    const aCargado = await sb.from("comprobantes_compra").update({ estado: "CARGADO" }).eq("id_comprobante", idComp);
    if (aCargado.error) return NextResponse.json({ error: aCargado.error.message }, { status: 500 });
  }

  // Paso 1: requeridos completos, sin efectos.
  if (body.paso === 1) {
    const faltan = [
      !comp.id_proveedor && "proveedor", !comp.tipo_comprobante && "tipo", !comp.fecha_comprobante && "fecha del comprobante",
      numeroProvisorio && "número", faltaTotal && "total",
    ].filter(Boolean);
    if (faltan.length) return NextResponse.json({ error: `Faltan requeridos: ${faltan.join(", ")}. No se puede avanzar.` }, { status: 422 });
    await sb.from("auditoria").insert({ modulo: "COMPRAS", accion: "CONFIRMAR_DATOS", descripcion: `Comprobante ${comp.numero_comprobante} (id ${idComp}): datos confirmados (paso 1)`, usuario_responsable: (nombre || user.email || "admin").slice(0, 150) });
    return NextResponse.json({ ok: true, paso: 1, estado: "CARGADO" });
  }

  if (faltaTotal) return NextResponse.json({ error: "Completá el total del comprobante: sin total no se imputa a la cuenta corriente" }, { status: 422 });

  // Cuadre: subtotal − descuento general + IVA + percepciones = total (solo si imputa a cuenta corriente).
  if (cta && !esTransferencia) {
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

  if (stock && !cta && !esTransferencia) {
    const r = await sb.from("items_compra").select("id_item,id_producto,estado_coincidencia").eq("id_comprobante", idComp);
    if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });
    const activos = ((r.data ?? []) as Item[]).filter((i) => !DESCARTADOS.includes(i.estado_coincidencia ?? ""));
    if (!activos.length || activos.some((i) => !i.id_producto)) {
      return NextResponse.json({ error: "Para mover stock, el comprobante tiene que tener renglones y todos vinculados a un producto" }, { status: 422 });
    }
  }

  // Vista previa de costos: no aplica nada. aplica = la regla dice Sí costo.
  if (body.previa_costos === true) {
    const it = await sb.from("items_compra").select("id_item,id_producto,cantidad,precio_unitario,descuento_pct,importe_total,factor_unidad").eq("id_comprobante", idComp);
    if (it.error) return NextResponse.json({ error: it.error.message }, { status: 500 });
    const costos = renglonesConCosto(String(comp.tipo_comprobante), (it.data ?? []) as RenglonCosto[]);
    const base = new Map<number, number>();
    if (costos.size) {
      const pr = await sb.from("productos").select("id_producto,costo_base").in("id_producto", [...costos.keys()]);
      if (pr.error) return NextResponse.json({ error: pr.error.message }, { status: 500 });
      for (const p of (pr.data ?? []) as { id_producto: number; costo_base: number | null }[]) base.set(p.id_producto, Number(p.costo_base ?? 0));
    }
    return NextResponse.json({ ok: true, previa: { ...previaCostos(costos, base), aplica: costo } });
  }

  // SÍ: la única función que aplica cuenta, stock y costo (todo o nada).
  const r = await rpcAprobar(true, efectosIn ? { cta: accionCta, stock: accionStock, costo: accionCosto } : undefined);
  if (r.res) return r.res;
  return NextResponse.json({ ok: true, resultado: r.data, pasos: pasosDe(r.data) });
}
