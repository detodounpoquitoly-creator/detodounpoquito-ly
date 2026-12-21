import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { previaCostos, renglonesConCosto, type RenglonCosto } from "@/lib/previa-costos";

// Corregir los efectos de un comprobante YA APROBADO (botón «Corregir efectos» de la pantalla completa).
// La única función que los aplica o revierte es corregir_impacto_comprobante
// (supabase/migrations/20261210_corregir_efectos_libre.sql).
//
//   solo_previa: true → NO escribe nada: devuelve el estado real + qué cambiaría.
//   sin solo_previa   → aplica y deja el motivo en auditoria (CORREGIR_EFECTOS).
//
// Reglas (las mismas de aprobar_comprobante / aplicar_cta_cte):
//   Cuenta/Stock → la acción se elige LIBREMENTE por comprobante (suma/resta/no): la regla del
//                  proveedor + tipo es solo la sugerencia. Sin elección ni regla, el signo sale
//                  del tipo (comprobante suma; nota de crédito o recibo resta). Nunca bloquea por falta de regla.
//   Costo   → X del renglón (sin descuento, sin IVA) contra productos.costo_base; no toca NOTA_*.
// El estado «real» se mide por el neto de los movimientos, no por los flags: arregla efectos parciales.
// La corrección NO reescribe la regla del proveedor (p_pisa_regla queda en false).

const MIGRACION = "supabase/migrations/20261210_corregir_efectos_libre.sql";

type Comp = {
  id_comprobante: number; id_proveedor: number | null; tipo_comprobante: string | null;
  numero_comprobante: string | null; estado: string; total_comprobante: number | null;
  imputa_cta_cte: boolean | null; imputa_stock: boolean | null; imputa_costo: boolean | null;
  cta_cte_aplicada_at: string | null; confirmacion_costos: Record<string, unknown> | null;
  efecto_cta_cte: string | null;
};
type Renglon = RenglonCosto & { id_item: number; id_producto: number | null; estado_coincidencia: string | null };
type Mov = { id_producto: number; tipo_movimiento: string; cantidad: number };
type Prod = { id_producto: number; nombre: string; costo_base: number | null; stock_actual: number | null };
type Hist = { id_producto: number; costo_anterior: number | null; costo_nuevo: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const esNota = (tipo: string) => /^nota/i.test(tipo);
const DESCARTADOS = ["IGNORAR", "DESCARTADO"];

// Mismo criterio que signo_cta_cte_efectivo: override del comprobante → regla → 0 (sin efecto).
function signoDe(efecto: string | null, accion: string) {
  if (efecto === "suma") return 1;
  if (efecto === "resta") return -1;
  if (efecto === "sin_accion") return 0;
  if (accion === "suma") return 1;
  if (accion === "resta") return -1;
  return 0;
}

const ACCIONES = ["suma", "resta", "sin_accion"];
const accionValida = (v: unknown): string | null =>
  typeof v === "string" && ACCIONES.includes(v) ? v : null;
// Sin regla ni override: el tipo manda (comprobante suma; nota de crédito o recibo resta).
const signoPorTipo = (tipo: string) => (tipo.match(/NOTA_CREDITO|RECIBO/i) ? -1 : 1);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  let body: { ctaCte?: boolean; stock?: boolean; costo?: boolean; motivo?: string; solo_previa?: boolean; ctaAccion?: string; stockAccion?: string } = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }

  const { data: comp, error: errComp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (errComp) return NextResponse.json({ error: errComp.message }, { status: 500 });
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  const c = comp as unknown as Comp;
  if (c.estado !== "APROBADO") {
    return NextResponse.json(
      { error: `Solo se corrigen los efectos de un comprobante APROBADO (estado actual: ${c.estado}).` },
      { status: 409 },
    );
  }

  const numero = String(c.numero_comprobante ?? "");
  const tipo = String(c.tipo_comprobante ?? "");
  const sel = "id_producto,tipo_movimiento,cantidad,origen";

  // --- Movimientos reales (no los flags): cuenta neta, stock neto por producto, pendientes ----------
  const [movCta, movMarca, movProd, movCompra, movRev, pend, items, regla] = await Promise.all([
    sb.from("movimientos_cuenta_proveedor").select("tipo,importe")
      .eq("id_proveedor", c.id_proveedor).eq("referencia_id", numero),
    sb.from("movimientos_stock").select(sel).like("referencia_id", `comprobante:${idComp}:item:%`),
    sb.from("movimientos_stock").select(sel).like("referencia_id", `comprobante:${idComp}:prod:%`),
    sb.from("movimientos_stock").select(sel).eq("origen", "COMPRA").eq("referencia_id", String(idComp)),
    sb.from("movimientos_stock").select(sel).eq("origen", "REVERSA_COMPRA").eq("referencia_id", String(idComp)),
    sb.from("ingresos_sin_confirmar").select("id").like("nota", `comprobante:${idComp}:%`),
    sb.from("items_compra")
      .select("id_item,id_producto,cantidad,precio_unitario,importe_total,descuento_pct,descuento_02_pct,descuento_03_pct,factor_unidad,estado_coincidencia")
      .eq("id_comprobante", idComp).order("id_item"),
    sb.from("regla_impacto_proveedor").select("accion_cta_cte,accion_stock,accion_costo")
      .eq("id_proveedor", c.id_proveedor).eq("tipo_comprobante", tipo).maybeSingle(),
  ]);
  const err = [movCta.error, movMarca.error, movProd.error, movCompra.error, movRev.error, pend.error, items.error, regla.error].find(Boolean);
  if (err) return NextResponse.json({ error: err.message }, { status: 500 });

  const ctaNeto = r2((movCta.data ?? []).reduce(
    (a, m) => a + (m.tipo === "DEBITO" ? Number(m.importe) : -Number(m.importe)), 0,
  ));
  const movs = [
    ...(movMarca.data ?? []), ...(movProd.data ?? []),
    ...(movCompra.data ?? []), ...(movRev.data ?? []),
  ] as unknown as Mov[];
  const netoPorProducto = new Map<number, number>();
  for (const m of movs) {
    const s = m.tipo_movimiento === "ENTRADA" ? Number(m.cantidad) : -Number(m.cantidad);
    netoPorProducto.set(m.id_producto, r2((netoPorProducto.get(m.id_producto) ?? 0) + s));
  }
  const pendientes = (pend.data ?? []).length;

  const ctaReal = ctaNeto !== 0;
  const stockReal = [...netoPorProducto.values()].some((n) => Math.abs(n) > 0.0001) || pendientes > 0;
  const costoReal = !!(c.confirmacion_costos && (c.confirmacion_costos as { aplicado?: boolean }).aplicado);
  const actual = { ctaCte: ctaReal, stock: stockReal, costo: costoReal };

  // Acción elegida por comprobante (libre): manda lo que eligió la pantalla.
  // Compatibilidad: si solo vino el booleano, se traduce con la regla/override o, sin ellos, con el tipo.
  if ((body.ctaAccion !== undefined && !accionValida(body.ctaAccion))
    || (body.stockAccion !== undefined && !accionValida(body.stockAccion))) {
    return NextResponse.json({ error: "Acción de efecto inválida (suma, resta o sin_accion)." }, { status: 400 });
  }

  const accionCta = String(regla.data?.accion_cta_cte ?? "");
  const accionStock = String(regla.data?.accion_stock ?? "");
  const signoRegla = signoDe(c.efecto_cta_cte, accionCta);
  const signoBase = signoRegla !== 0 ? signoRegla : signoPorTipo(tipo);
  const sentidoBase: "suma" | "resta" = accionStock === "suma" || accionStock === "resta"
    ? accionStock
    : (signoPorTipo(tipo) > 0 ? "suma" : "resta");

  const ctaAccionProp = accionValida(body.ctaAccion)
    ?? (body.ctaCte === true ? (signoBase > 0 ? "suma" : "resta")
      : body.ctaCte === false ? "sin_accion"
      : actual.ctaCte ? (ctaNeto > 0 ? "suma" : "resta") : "sin_accion");
  const stockAccionProp = accionValida(body.stockAccion)
    ?? (body.stock === true ? sentidoBase
      : body.stock === false ? "sin_accion"
      : actual.stock ? sentidoBase : "sin_accion");

  // Propuesto: las acciones elegidas; si no mandó nada, se queda como está.
  const prop = {
    ctaCte: ctaAccionProp !== "sin_accion",
    stock: stockAccionProp !== "sin_accion",
    costo: body.costo ?? actual.costo,
  };
  const signo = ctaAccionProp === "resta" ? -1 : ctaAccionProp === "suma" ? 1 : signoBase;
  const sentidoStock = stockAccionProp === "resta" ? "resta" : "suma";

  const filas = (items.data ?? []) as unknown as Renglon[];
  const activos = filas.filter((f) => !DESCARTADOS.includes(String(f.estado_coincidencia ?? "")));
  const sinProducto = activos.filter((f) => !f.id_producto);
  const total = Number(c.total_comprobante ?? 0);

  // --- Cuenta corriente ---------------------------------------------------------------------
  const { data: cuenta } = await sb.from("cuentas_proveedor")
    .select("saldo_deuda").eq("id_proveedor", c.id_proveedor).maybeSingle();
  const saldoActual = r2(Number(cuenta?.saldo_deuda ?? 0));
  let cuentaPrevia: { antes: number; despues: number; signo: number } | null = null;
  // Cambio de signo con la cuenta ya aplicada (ej. quedó sumando y era resta): se deshace y se vuelve a
  // aplicar con el signo nuevo en un solo paso.
  const daVuelta = prop.ctaCte && actual.ctaCte && Math.sign(ctaNeto) !== signo;
  if (prop.ctaCte !== actual.ctaCte || daVuelta) {
    const despues = prop.ctaCte ? r2(saldoActual - (daVuelta ? ctaNeto : 0) + signo * total) : r2(saldoActual - ctaNeto);
    cuentaPrevia = { antes: saldoActual, despues, signo };
  }

  // --- Productos y stock --------------------------------------------------------------------
  const esperado = new Map<number, number>();
  for (const f of activos) {
    if (!f.id_producto) continue;
    const cant = Number(f.cantidad || 0) * (Number(f.factor_unidad) || 1);
    esperado.set(f.id_producto, r2((esperado.get(f.id_producto) ?? 0) + cant));
  }
  const ids = [...new Set([...esperado.keys(), ...netoPorProducto.keys()])];
  let prods: Prod[] = [];
  if (ids.length) {
    const rp = await sb.from("productos").select("id_producto,nombre,costo_base,stock_actual").in("id_producto", ids);
    if (rp.error) return NextResponse.json({ error: rp.error.message }, { status: 500 });
    prods = (rp.data ?? []) as unknown as Prod[];
  }
  const porId = new Map<number, { nombre: string; costo_base: number; stock_actual: number }>(
    prods.map((p) => [p.id_producto, {
      nombre: p.nombre,
      costo_base: Number(p.costo_base ?? 0),
      stock_actual: Number(p.stock_actual ?? 0),
    }]),
  );

  const stockPrevio: { id_producto: number; nombre: string; delta: number; antes: number; despues: number }[] = [];
  if (prop.stock !== actual.stock) {
    for (const pid of ids) {
      const esperadoProd = esperado.get(pid) ?? 0;
      const neto = netoPorProducto.get(pid) ?? 0;
      const delta = prop.stock
        ? (sentidoStock === "suma"
            ? esperadoProd - Math.max(neto, 0)
            : -(esperadoProd - Math.max(-neto, 0)))
        : -neto;
      if (Math.abs(delta) <= 0.0001) continue;
      const p = porId.get(pid);
      const antes = Number(p?.stock_actual ?? 0);
      stockPrevio.push({
        id_producto: pid,
        nombre: p?.nombre ?? `Producto ${pid}`,
        delta: r2(delta),
        antes,
        despues: r2(antes + delta),
      });
    }
  }

  // --- Costos -------------------------------------------------------------------------------
  type CostoDetalle = { id_producto: number; nombre: string; antes: number; despues: number; omite?: boolean };
  let costos: {
    modo: "aplicar" | "revertir" | null;
    sube: number; baja: number; igual: number; nuevo: number; total: number;
    detalle: CostoDetalle[];
  } = { modo: null, sube: 0, baja: 0, igual: 0, nuevo: 0, total: 0, detalle: [] };

  if (prop.costo !== actual.costo) {
    if (prop.costo) {
      const map = renglonesConCosto(tipo, filas);
      const base = new Map<number, number>([...porId].map(([pid, p]) => [pid, p.costo_base]));
      const previa = previaCostos(map, base);
      const detalle: CostoDetalle[] = [...map.entries()]
        .filter(([pid, nuevo]) => Math.abs((base.get(pid) ?? 0) - nuevo) > 0.005 || !((base.get(pid) ?? 0) > 0))
        .slice(0, 40)
        .map(([pid, nuevo]) => ({
          id_producto: pid,
          nombre: porId.get(pid)?.nombre ?? `Producto ${pid}`,
          antes: base.get(pid) ?? 0,
          despues: nuevo,
        }));
      costos = { modo: "aplicar", ...previa, detalle };
    } else {
      const rh = await sb.from("historial_costos")
        .select("id_producto,costo_anterior,costo_nuevo")
        .eq("origen_cambio", `COMPRA ${numero}`).order("id_historial", { ascending: false });
      if (rh.error) return NextResponse.json({ error: rh.error.message }, { status: 500 });
      const vistos = new Set<number>();
      const detalle: CostoDetalle[] = [];
      for (const h of (rh.data ?? []) as unknown as Hist[]) {
        if (vistos.has(h.id_producto)) continue;
        vistos.add(h.id_producto);
        const p = porId.get(h.id_producto);
        if (!p) continue;
        // Si el costo actual ya no es el que puso este comprobante, la reversa lo omite.
        const omite = Math.abs(p.costo_base - Number(h.costo_nuevo ?? 0)) > 0.005;
        detalle.push({
          id_producto: h.id_producto,
          nombre: p.nombre,
          antes: p.costo_base,
          despues: Number(h.costo_anterior ?? 0),
          omite,
        });
      }
      costos = {
        modo: "revertir", sube: 0, baja: 0, igual: 0, nuevo: 0,
        total: detalle.length, detalle: detalle.slice(0, 40),
      };
    }
  }

  // --- Avisos / bloqueos --------------------------------------------------------------------
  const avisos: string[] = [];
  const bloqueos: string[] = [];

  if (prop.ctaCte && !actual.ctaCte && !(total > 0)) {
    bloqueos.push("El comprobante no tiene total: no se puede imputar a la cuenta corriente.");
  }
  const vinculados = activos.filter((f) => f.id_producto);
  let faltanRenglones = false;
  if (prop.stock && !actual.stock && vinculados.length === 0) {
    faltanRenglones = true;
    bloqueos.push(activos.length === 0
      ? "Faltan renglones para sumar stock: este comprobante no tiene renglones cargados."
      : "Faltan renglones para sumar stock: ningún renglón está vinculado a un producto.");
  } else if (prop.stock && !actual.stock && sinProducto.length > 0) {
    faltanRenglones = true;
    bloqueos.push("Para mover stock, todos los renglones del comprobante tienen que estar vinculados a un producto.");
  }
  if (prop.costo && !actual.costo && !esNota(tipo) && vinculados.length === 0) {
    faltanRenglones = true;
    bloqueos.push("Faltan renglones para aplicar el costo: no hay renglones vinculados a un producto.");
  }
  if (daVuelta) {
    avisos.push(`La cuenta ya estaba aplicada ${ctaNeto > 0 ? "sumando" : "restando"} deuda: se deshace y se vuelve a aplicar ${signo > 0 ? "sumando" : "restando"}.`);
  }
  if (prop.ctaCte && !actual.ctaCte && (accionCta === "suma" || accionCta === "resta") && ctaAccionProp !== accionCta) {
    avisos.push(`La regla de este proveedor sugiere “${accionCta}” para la cuenta, pero elegiste “${ctaAccionProp}” para ESTE comprobante: manda tu elección.`);
  }
  if (prop.costo && !actual.costo && esNota(tipo)) avisos.push("Las notas de crédito no actualizan costos.");
  if (prop.costo && !actual.costo && !esNota(tipo) && costos.modo === "aplicar" && costos.total === 0) {
    avisos.push("No hay renglones con costo para aplicar (sin precio o bonificaciones): el costo no cambia.");
  }
  if (prop.costo && !actual.costo && costos.baja > 0) {
    avisos.push(`${costos.baja} producto(s) quedarían con un costo más bajo que el actual: revisá el detalle antes de aplicar.`);
  }
  if (!prop.stock && actual.stock) avisos.push("Se va a quitar el stock que ingresó este comprobante.");
  if (!prop.ctaCte && actual.ctaCte) avisos.push("Se va a deshacer la deuda de este comprobante en la cuenta corriente.");
  if (!prop.costo && actual.costo) avisos.push("Se va a devolver el costo anterior de los productos de este comprobante.");
  if (!prop.ctaCte && !prop.stock && !prop.costo) avisos.push("Sin ninguna tilde no queda ningún efecto aplicado.");
  if (pendientes > 0) avisos.push(`${pendientes} renglón(es) con stock pendiente de confirmar. Al quitar el stock, se descartan.`);

  if (body.solo_previa) {
    return NextResponse.json({
      ok: true,
      actual,
      propuesto: prop,
      acciones: { cta: ctaAccionProp, stock: stockAccionProp },
      regla: regla.data ?? null,
      signo,
      cuenta: cuentaPrevia,
      stock: stockPrevio,
      costos,
      avisos,
      bloqueado: bloqueos.length > 0,
      bloqueos,
      faltanRenglones,
    });
  }

  if (bloqueos.length) {
    return NextResponse.json({ error: bloqueos.join(" "), bloqueos }, { status: 422 });
  }

  // --- Aplicar ------------------------------------------------------------------------------
  const motivo = String(body.motivo ?? "").trim();
  if (motivo.length < 3) {
    return NextResponse.json({ error: "Escribí el motivo de la corrección (queda en la auditoría)." }, { status: 400 });
  }

  const r = await sb.rpc("corregir_impacto_comprobante", {
    p_id: idComp,
    p_cta: prop.ctaCte,
    p_stock: prop.stock,
    p_usuario: (nombre || user.email || "admin").slice(0, 150),
    p_motivo: motivo.slice(0, 300),
    p_costo: prop.costo,
    p_cta_accion: ctaAccionProp,
    p_stock_accion: stockAccionProp,
  });
  if (r.error) {
    const code = r.error.code;
    if (code === "PGRST202" || code === "42883") {
      return NextResponse.json({ error: `Para corregir los efectos falta correr en Supabase ${MIGRACION}. No se aplicó nada.` }, { status: 409 });
    }
    if (code === "P0001") {
      return NextResponse.json({ error: `${r.error.message.replace(/\.$/, "")}. No se aplicó nada.` }, { status: 422 });
    }
    return NextResponse.json({ error: r.error.message }, { status: 500 });
  }

  const res = (r.data ?? {}) as Record<string, unknown>;
  const pasos: string[] = [];
  if (Number(res.cuenta_aplicada ?? 0) > 0 && !(Number(res.cuenta_revertida ?? 0) > 0)) pasos.push("Cuenta corriente imputada.");
  if (Number(res.cuenta_revertida ?? 0) > 0 && Number(res.cuenta_aplicada ?? 0) > 0) pasos.push("Cuenta corriente dada vuelta (se deshizo y se aplicó con el signo nuevo).");
  else if (Number(res.cuenta_revertida ?? 0) > 0) pasos.push("Cuenta corriente deshecha.");
  if (Number(res.stock_aplicados ?? 0) > 0) pasos.push(`Stock sumado en ${res.stock_aplicados} producto(s).`);
  if (Number(res.stock_revertidos ?? 0) > 0) pasos.push(`Stock revertido en ${res.stock_revertidos} producto(s).`);
  if (Number(res.stock_ya_estaban ?? 0) > 0) pasos.push(`${res.stock_ya_estaban} producto(s) ya tenían su stock aplicado.`);
  if (Number(res.costos_aplicados ?? 0) > 0) pasos.push(`${res.costos_aplicados} costo(s) actualizados.`);
  if (Number(res.costos_revertidos ?? 0) > 0) pasos.push(`${res.costos_revertidos} costo(s) revertidos.`);
  if (Number(res.costos_omitidos ?? 0) > 0) pasos.push(`${res.costos_omitidos} costo(s) no se revirtieron (otro los cambió después).`);
  if (!pasos.length) pasos.push("No había nada que corregir: los efectos ya coincidían.");

  return NextResponse.json({ ok: true, resultado: res, pasos });
}
