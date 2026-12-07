import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { vincularRenglon } from "@/lib/vincular-renglon";

// Guarda los datos editables de un comprobante (cabecera + renglones) y deja auditoría.
// Funciona con o sin las columnas nuevas de Fase 3a: si la base todavía no las tiene,
// reintenta sin ellas (código 42703 / PGRST204).
// Aprobado (o con cuenta corriente aplicada): todo va en una sola transacción por editar_comprobante_aprobado,
// que ajusta deuda y stock. Sin esa función (migración sin aplicar) no se edita.

type ItemIn = {
  // Sin importes y con `id_producto` (número o null): sólo vincula/desvincula el renglón (y crea el alias del proveedor).
  id_item: number; cantidad?: number; precio_unitario?: number; descuento_pct?: number; importe_total?: number;
  iva_pct?: number | null; perc_iibb?: number | null; perc_iva?: number | null;
  descuento_02_pct?: number | null; descuento_03_pct?: number | null;
  // Sólo vienen si se cambiaron en la pantalla.
  descripcion_original?: string; factor_unidad?: number; id_producto?: number | null;
};

const sinColumna = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204");
const num = (v: unknown) => Number(v);
const finito = (v: number) => Number.isFinite(v);
const sinFuncion = (e: { code?: string }) => e.code === "42883" || e.code === "PGRST202";
const MIGRACION = "supabase/migrations/20261126_comprobante_editar_borrar.sql";

// Cambios opcionales del renglón: valida y devuelve sólo los que vinieron.
function opcionales(it: ItemIn): { campos: Record<string, unknown>; error?: string } {
  const campos: Record<string, unknown> = {};
  if (it.descripcion_original !== undefined) {
    const d = String(it.descripcion_original).trim();
    if (!d || d.length > 250) return { campos, error: "descripción inválida" };
    campos.descripcion_original = d;
  }
  if (it.factor_unidad !== undefined) {
    if (!(num(it.factor_unidad) > 0)) return { campos, error: "el factor tiene que ser mayor a 0" };
    campos.factor_unidad = num(it.factor_unidad);
  }
  if (it.id_producto !== undefined) {
    if (it.id_producto !== null && !(Number.isInteger(it.id_producto) && it.id_producto > 0)) return { campos, error: "producto inválido" };
    campos.id_producto = it.id_producto;
  }
  return { campos };
}

const importeDe = (it: ItemIn) =>
  it.importe_total != null ? num(it.importe_total) : Math.round(num(it.cantidad) * num(it.precio_unitario) * (1 - num(it.descuento_pct) / 100) * 100) / 100;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const { data: actual, error: errAct } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (errAct) return NextResponse.json({ error: errAct.message }, { status: 500 });
  if (!actual) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  const aprobado = actual.estado === "APROBADO" || !!actual.cta_cte_aplicada_at;

  // Estado editable solo entre BORRADOR / CARGADO / REVISAR: APROBADO se consigue con el botón Aprobar.
  const ESTADOS_EDITABLES = ["BORRADOR", "CARGADO", "REVISAR"];
  let estadoNuevo: string | null = null;
  if (typeof body.estado === "string" && body.estado !== actual.estado) {
    if (!ESTADOS_EDITABLES.includes(body.estado)) return NextResponse.json({ error: "Estado inválido: usá BORRADOR, CARGADO o REVISAR (APROBADO va por el botón Aprobar)." }, { status: 400 });
    if (aprobado) return NextResponse.json({ error: "Un comprobante aprobado no cambia de estado." }, { status: 409 });
    estadoNuevo = body.estado;
  }

  const fecha = String(body.fecha_comprobante ?? actual.fecha_comprobante);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });

  // Si no cambiaron se dejan tal cual están (normalizarlos contaría como cambio en un aprobado).
  const tipo = body.tipo_comprobante == null || body.tipo_comprobante === actual.tipo_comprobante
    ? String(actual.tipo_comprobante) : String(body.tipo_comprobante).trim().toUpperCase();
  const numero = body.numero_comprobante == null || body.numero_comprobante === actual.numero_comprobante
    ? String(actual.numero_comprobante) : String(body.numero_comprobante).trim();
  if (!tipo || tipo.length > 20) return NextResponse.json({ error: "Tipo de comprobante inválido" }, { status: 400 });
  if (!numero || numero.length > 30) return NextResponse.json({ error: "Número de comprobante inválido" }, { status: 400 });

  const subtotal = num(body.subtotal ?? actual.subtotal);
  const iva = num(body.total_iva ?? actual.total_iva);
  const percIibb = num(body.perc_iibb ?? actual.perc_iibb ?? 0);
  const percIva = num(body.perc_iva ?? actual.perc_iva ?? 0);
  const total = num(body.total_comprobante ?? actual.total_comprobante);
  // Retención de cabecera (importe en pesos; no suma al total). Se guarda en la columna existente `retenciones`.
  const retenciones = num(body.retenciones ?? actual.retenciones ?? 0);
  if (![subtotal, iva, percIibb, percIva, total, retenciones].every(finito) || subtotal < 0 || iva < 0 || percIibb < 0 || percIva < 0 || total < 0 || retenciones < 0) {
    return NextResponse.json({ error: "Importes inválidos" }, { status: 400 });
  }
  // Descuento escrito a mano: sólo se toca si vino en el pedido. null = vuelve a la suma de renglones.
  const mandaDescuento = body.descuento !== undefined;
  const descuento = body.descuento === null ? null : num(body.descuento);
  if (mandaDescuento && descuento !== null && !(finito(descuento) && descuento >= 0)) {
    return NextResponse.json({ error: "Descuento inválido" }, { status: 400 });
  }

  const cabeceraBase: Record<string, unknown> = {
    tipo_comprobante: tipo,
    numero_comprobante: numero,
    fecha_comprobante: fecha,
    subtotal, total_iva: iva,
    total_percepciones: Math.round((percIibb + percIva) * 100) / 100,
    total_comprobante: total,
    nota_revision: typeof body.nota_revision === "string" ? body.nota_revision.trim() || null : actual.nota_revision,
  };
  // Proveedor: solo cambia si vino en el pedido (la lista lo edita con un selector).
  if (body.id_proveedor != null) {
    const idProv = Number(body.id_proveedor);
    if (!Number.isInteger(idProv) || idProv <= 0) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 });
    cabeceraBase.id_proveedor = idProv;
  }
  const items = Array.isArray(body.items) ? (body.items as ItemIn[]) : [];

  // Vinculación sola (borrador o aprobado): la misma lógica que Mapeo (lib/vincular-renglon.ts).
  const usuario = (nombre || user.email || "admin").slice(0, 150);
  const soloVincular = items.filter((it) => it.cantidad === undefined && it.id_producto !== undefined);
  if (soloVincular.length) {
    const { data: delComp } = await sb.from("items_compra").select("id_item").eq("id_comprobante", idComp).in("id_item", soloVincular.map((it) => it.id_item));
    const propios = new Set((delComp ?? []).map((x) => Number(x.id_item)));
    const stock: unknown[] = [];
    for (const it of soloVincular) {
      if (!propios.has(it.id_item)) return NextResponse.json({ error: `Renglón ${it.id_item}: no encontrado.` }, { status: 404 });
      const v = await vincularRenglon(sb, { id_item: it.id_item, id_producto: it.id_producto ?? null, usuario });
      if (!v.ok) return NextResponse.json({ error: `Renglón ${it.id_item}: ${v.error}` }, { status: v.status });
      stock.push(...v.stock);
    }
    const resto = items.filter((it) => !soloVincular.includes(it));
    if (!resto.length && Object.keys(body).every((k) => k === "items")) return NextResponse.json({ ok: true, deuda: [], stock });
    items.splice(0, items.length, ...resto);
  }
  // Renglones guardados completos (Revisión) que cambiaron de producto: después de guardar pasan por la misma lógica.
  const vincularDespues = items.filter((it) => typeof it.id_producto === "number");
  const terminarVinculos = async () => {
    for (const it of vincularDespues) await vincularRenglon(sb, { id_item: it.id_item, id_producto: it.id_producto as number, usuario });
  };

  if (aprobado) {
    // Sólo las claves que vinieron en el pedido: un guardado parcial no pisa el resto.
    const cab: Record<string, unknown> = {};
    for (const k of ["tipo_comprobante", "numero_comprobante", "fecha_comprobante", "subtotal", "total_iva", "total_comprobante", "id_proveedor"]) {
      if (body[k] != null) cab[k] = cabeceraBase[k];
    }
    if (body.nota_revision !== undefined) cab.nota_revision = cabeceraBase.nota_revision;
    if (body.perc_iibb != null || body.perc_iva != null) {
      Object.assign(cab, { perc_iibb: percIibb, perc_iva: percIva, total_percepciones: cabeceraBase.total_percepciones });
    }
    if (body.retenciones != null) cab.retenciones = retenciones;
    if (mandaDescuento) cab.descuento = descuento;

    const filas: Record<string, unknown>[] = [];
    const descuentosExtra: Array<{ id_item: number; descuento_02_pct?: number; descuento_03_pct?: number }> = [];
    for (const it of items) {
      const op = opcionales(it);
      const valores = { cantidad: num(it.cantidad), precio_unitario: num(it.precio_unitario), descuento_pct: num(it.descuento_pct), importe_total: importeDe(it) };
      if (!Number.isInteger(it.id_item) || !Object.values(valores).every(finito) || op.error) {
        return NextResponse.json({ error: `Renglón ${it.id_item}: ${op.error ?? "importes inválidos"}. No se guardó nada.` }, { status: 400 });
      }
      const extra: Record<string, unknown> = {};
      for (const k of ["iva_pct", "perc_iibb", "perc_iva"] as const) if (it[k] != null) extra[k] = num(it[k]);
      // Descuentos 02 y 03: la RPC todavía no los conoce, se guardan después (ver abajo).
      const dtos: Record<string, unknown> = {};
      for (const k of ["descuento_02_pct", "descuento_03_pct"] as const) if (it[k] != null) dtos[k] = num(it[k]);
      if (Object.keys(dtos).length) descuentosExtra.push({ id_item: it.id_item, ...dtos });
      filas.push({ id_item: it.id_item, ...valores, ...extra, ...op.campos });
    }

    // La función registra la auditoría y valida es_admin() con la sesión del usuario.
    const r = await sb.rpc("editar_comprobante_aprobado", { p_id: idComp, p_cab: cab, p_items: filas });
    if (r.error) {
      if (sinFuncion(r.error)) return NextResponse.json({ error: `Para editar un comprobante aprobado falta correr en Supabase ${MIGRACION}. No se guardó nada.` }, { status: 409 });
      if (r.error.code === "23505") return NextResponse.json({ error: "Ya existe un comprobante con ese tipo y número para el proveedor" }, { status: 409 });
      if (r.error.code === "P0001") return NextResponse.json({ error: `${r.error.message.replace(/\.$/, "")}. No se guardó nada.` }, { status: 422 });
      return NextResponse.json({ error: r.error.message }, { status: 500 });
    }
    await terminarVinculos();
    // Descuentos 02/03 (cadena nueva): columnas que la RPC no maneja. Si faltan, se ignora sin romper.
    for (const d of descuentosExtra) {
      const { id_item, ...valoresD } = d;
      const upd = await sb.from("items_compra").update(valoresD).eq("id_item", id_item).eq("id_comprobante", idComp);
      if (upd.error && !sinColumna(upd.error)) return NextResponse.json({ error: `Renglón ${id_item}: ${upd.error.message}` }, { status: 500 });
    }
    const res = (r.data ?? {}) as { deuda?: unknown[]; stock?: unknown[] };
    return NextResponse.json({ ok: true, deuda: res.deuda ?? [], stock: res.stock ?? [] });
  }

  const cabeceraExtra: Record<string, unknown> = { ...cabeceraBase, perc_iibb: percIibb, perc_iva: percIva, retenciones };
  if (estadoNuevo) { cabeceraBase.estado = estadoNuevo; cabeceraExtra.estado = estadoNuevo; }
  if (typeof body.imputa_costo === "boolean") cabeceraExtra.imputa_costo = body.imputa_costo;
  // Efectos: se guardan con el borrador para que sobrevivan a recargar la página.
  const efectos: Record<string, unknown> = {};
  if (typeof body.imputa_cta_cte === "boolean") efectos.imputa_cta_cte = body.imputa_cta_cte;
  if (typeof body.imputa_stock === "boolean") efectos.imputa_stock = body.imputa_stock;
  Object.assign(cabeceraBase, efectos);
  Object.assign(cabeceraExtra, efectos);
  // Modificación: cuándo y quién (columnas nuevas; si la base no las tiene se reintenta sin ellas).
  const conModificacion = {
    ...cabeceraExtra,
    fecha_modificacion: new Date().toISOString(),
    usuario_modificacion: (nombre || user.email || "admin").slice(0, 150),
  };

  const errores: string[] = [];
  const avisoDescuento = `El descuento no se guardó: falta correr ${MIGRACION}`;
  let up = await sb.from("comprobantes_compra").update(mandaDescuento ? { ...conModificacion, descuento } : conModificacion).eq("id_comprobante", idComp);
  if (mandaDescuento && up.error && sinColumna(up.error)) {
    if (descuento !== null) errores.push(avisoDescuento);
    up = await sb.from("comprobantes_compra").update(conModificacion).eq("id_comprobante", idComp);
  }
  if (up.error && sinColumna(up.error)) up = await sb.from("comprobantes_compra").update(cabeceraExtra).eq("id_comprobante", idComp);
  if (up.error && sinColumna(up.error)) up = await sb.from("comprobantes_compra").update(cabeceraBase).eq("id_comprobante", idComp);
  if (up.error) {
    if (up.error.code === "23505") return NextResponse.json({ error: "Ya existe un comprobante con ese tipo y número para el proveedor" }, { status: 409 });
    return NextResponse.json({ error: up.error.message }, { status: 500 });
  }

  // El trigger recalcula imputa_* al cambiar tipo o proveedor. Si la pantalla mandó efectos elegidos a mano,
  // se reescriben en una segunda vuelta (ahí el trigger no se dispara) para que la regla no los pise.
  const cambioIdentidad = tipo !== String(actual.tipo_comprobante)
    || (cabeceraBase.id_proveedor != null && Number(cabeceraBase.id_proveedor) !== Number(actual.id_proveedor));
  if (Object.keys(efectos).length && cambioIdentidad) {
    const re = await sb.from("comprobantes_compra").update(efectos).eq("id_comprobante", idComp);
    if (re.error) errores.push(`Efectos: ${re.error.message}`);
  }

  for (const it of items) {
    if (!Number.isInteger(it.id_item)) { errores.push("Ítem sin id"); continue; }
    const cantidad = num(it.cantidad), precio = num(it.precio_unitario), dto = num(it.descuento_pct), importe = importeDe(it);
    if (![cantidad, precio, dto, importe].every(finito) || cantidad <= 0 || precio < 0 || dto < 0 || dto >= 100 || importe < 0) {
      errores.push(`Ítem ${it.id_item}: importes inválidos`); continue;
    }
    const op = opcionales(it);
    if (op.error) { errores.push(`Ítem ${it.id_item}: ${op.error}`); continue; }
    // El importe se guarda como lo muestra la pantalla (se puede corregir a mano).
    const base: Record<string, unknown> = { cantidad, precio_unitario: precio, descuento_pct: dto, importe_total: importe, ...op.campos };
    if ("id_producto" in op.campos) base.estado_coincidencia = op.campos.id_producto ? "MANUAL" : "PENDIENTE";
    const extra = {
      ...base, iva_pct: num(it.iva_pct ?? 21), perc_iibb: num(it.perc_iibb ?? 0), perc_iva: num(it.perc_iva ?? 0),
      descuento_02_pct: num(it.descuento_02_pct ?? 0), descuento_03_pct: num(it.descuento_03_pct ?? 0),
    };
    let r = await sb.from("items_compra").update(extra).eq("id_item", it.id_item).eq("id_comprobante", idComp);
    if (r.error && sinColumna(r.error)) r = await sb.from("items_compra").update(base).eq("id_item", it.id_item).eq("id_comprobante", idComp);
    if (r.error) errores.push(`Ítem ${it.id_item}: ${r.error.message}`);
  }
  if (!errores.some((e) => e.startsWith("Ítem"))) await terminarVinculos();

  await sb.from("auditoria").insert({
    modulo: "COMPRAS", accion: "EDITAR_COMPROBANTE",
    descripcion: `Comprobante ${actual.numero_comprobante} (id ${idComp}) editado` + (errores.length ? ` con ${errores.length} error(es)` : ""),
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
    datos_anteriores: {
      subtotal: actual.subtotal, total_iva: actual.total_iva, total_percepciones: actual.total_percepciones,
      total_comprobante: actual.total_comprobante, nota_revision: actual.nota_revision,
    },
    datos_nuevos: { subtotal, ...(mandaDescuento ? { descuento } : {}), total_iva: iva, perc_iibb: percIibb, perc_iva: percIva, total_comprobante: total, items: items.length, errores },
  });

  if (errores.length) return NextResponse.json({ ok: false, errores }, { status: 207 });
  return NextResponse.json({ ok: true });
}
