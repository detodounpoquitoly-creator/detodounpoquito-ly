import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { calcular } from "@/lib/calculos-costos";

// Guarda los datos editables de un comprobante (cabecera + renglones) y deja auditoría.
// Funciona con o sin las columnas nuevas de Fase 3a: si la base todavía no las tiene,
// reintenta sin ellas (código 42703 / PGRST204).

type ItemIn = {
  id_item: number; cantidad?: number; precio_unitario?: number; descuento_pct?: number; importe_total?: number;
  // Vinculación: con `id_producto` (número o null) el renglón se vincula/desvincula y se crea el alias del proveedor.
  id_producto?: number | null;
  iva_pct?: number | null; perc_iibb?: number | null; perc_iva?: number | null;
};

const sinColumna = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204");
const num = (v: unknown) => Number(v);
const finito = (v: number) => Number.isFinite(v);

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
  const autor = (nombre || user.email || "admin").slice(0, 150);
  if (actual.estado === "APROBADO") {
    // En un aprobado solo se corrige la nota o la vinculación de renglones (sin tocar importes).
    const claves = Object.keys(body);
    const soloVincular = claves.length === 1 && claves[0] === "items" && Array.isArray(body.items) && body.items.length > 0
      && (body.items as ItemIn[]).every((it) => it.cantidad === undefined && it.id_producto !== undefined);
    if (!soloVincular) {
      if (claves.length === 1 && claves[0] === "nota_revision") {
        const nota = typeof body.nota_revision === "string" ? body.nota_revision.trim() || null : null;
        let u = await sb.from("comprobantes_compra").update({ nota_revision: nota, fecha_modificacion: new Date().toISOString(), usuario_modificacion: autor }).eq("id_comprobante", idComp);
        if (u.error && sinColumna(u.error)) u = await sb.from("comprobantes_compra").update({ nota_revision: nota }).eq("id_comprobante", idComp);
        if (u.error) return NextResponse.json({ error: u.error.message }, { status: 500 });
        await sb.from("auditoria").insert({
          modulo: "COMPRAS", accion: "EDITAR_COMPROBANTE", usuario_responsable: autor,
          descripcion: `Nota del comprobante ${actual.numero_comprobante} (id ${idComp}) editada`,
          datos_anteriores: { nota_revision: actual.nota_revision }, datos_nuevos: { nota_revision: nota },
        });
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({ error: "El comprobante está aprobado: no se editan datos. Corregí el impacto desde la grilla." }, { status: 409 });
    }
  }

  const fecha = String(body.fecha_comprobante ?? actual.fecha_comprobante);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });

  const tipo = String(body.tipo_comprobante ?? actual.tipo_comprobante).trim().toUpperCase();
  const numero = String(body.numero_comprobante ?? actual.numero_comprobante).trim();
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
  const cabeceraExtra: Record<string, unknown> = { ...cabeceraBase, perc_iibb: percIibb, perc_iva: percIva, retenciones };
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
    usuario_modificacion: autor,
  };

  let up = await sb.from("comprobantes_compra").update(conModificacion).eq("id_comprobante", idComp);
  if (up.error && sinColumna(up.error)) up = await sb.from("comprobantes_compra").update(cabeceraExtra).eq("id_comprobante", idComp);
  if (up.error && sinColumna(up.error)) up = await sb.from("comprobantes_compra").update(cabeceraBase).eq("id_comprobante", idComp);
  if (up.error) {
    if (up.error.code === "23505") return NextResponse.json({ error: "Ya existe un comprobante con ese tipo y número para el proveedor" }, { status: 409 });
    return NextResponse.json({ error: up.error.message }, { status: 500 });
  }

  const items = Array.isArray(body.items) ? (body.items as ItemIn[]) : [];
  const errores: string[] = [];
  for (const it of items) {
    if (!Number.isInteger(it.id_item)) { errores.push("Ítem sin id"); continue; }
    if (it.cantidad === undefined && it.id_producto !== undefined) {
      // Solo vinculación del renglón con un producto (o desvinculación con null).
      const idProd = it.id_producto === null ? null : Number(it.id_producto);
      if (idProd !== null && (!Number.isInteger(idProd) || idProd <= 0)) { errores.push(`Ítem ${it.id_item}: producto inválido`); continue; }
      const v = await sb.from("items_compra")
        .update({ id_producto: idProd, estado_coincidencia: idProd ? "COINCIDENCIA" : "PENDIENTE" })
        .eq("id_item", it.id_item).eq("id_comprobante", idComp)
        .select("descripcion_original").maybeSingle();
      if (v.error) { errores.push(`Ítem ${it.id_item}: ${v.error.message}`); continue; }
      if (!v.data) { errores.push(`Ítem ${it.id_item}: no encontrado`); continue; }
      const idProv = (cabeceraBase.id_proveedor as number | undefined) ?? actual.id_proveedor;
      if (idProd && idProv) {
        await sb.from("alias_producto_proveedor").upsert(
          { descripcion_original: v.data.descripcion_original, id_producto: idProd, id_proveedor: idProv },
          { onConflict: "descripcion_original,id_proveedor", ignoreDuplicates: true },
        );
      }
      continue;
    }
    const cantidad = num(it.cantidad), precio = num(it.precio_unitario), dto = num(it.descuento_pct), importe = num(it.importe_total ?? 0); // se recalcula abajo
    if (![cantidad, precio, dto, importe].every(finito) || cantidad <= 0 || precio < 0 || dto < 0 || dto >= 100 || importe < 0) {
      errores.push(`Ítem ${it.id_item}: importes inválidos`); continue;
    }
    const base: Record<string, unknown> = {
      cantidad, precio_unitario: precio, descuento_pct: dto,
      // Cálculo único (lib/calculos-costos): X = cantidad·precio, menos D% (sin impuestos).
      importe_total: calcular({ X: cantidad * precio, descPct: dto, ivaPct: 0, piibbPct: 0, pivaPct: 0 }).total,
    };
    const extra = { ...base, iva_pct: num(it.iva_pct ?? 21), perc_iibb: num(it.perc_iibb ?? 0), perc_iva: num(it.perc_iva ?? 0) };
    let r = await sb.from("items_compra").update(extra).eq("id_item", it.id_item).eq("id_comprobante", idComp);
    if (r.error && sinColumna(r.error)) r = await sb.from("items_compra").update(base).eq("id_item", it.id_item).eq("id_comprobante", idComp);
    if (r.error) errores.push(`Ítem ${it.id_item}: ${r.error.message}`);
  }

  await sb.from("auditoria").insert({
    modulo: "COMPRAS", accion: "EDITAR_COMPROBANTE",
    descripcion: `Comprobante ${actual.numero_comprobante} (id ${idComp}) editado` + (errores.length ? ` con ${errores.length} error(es)` : ""),
    usuario_responsable: autor,
    datos_anteriores: {
      subtotal: actual.subtotal, total_iva: actual.total_iva, total_percepciones: actual.total_percepciones,
      total_comprobante: actual.total_comprobante, nota_revision: actual.nota_revision,
    },
    datos_nuevos: { subtotal, total_iva: iva, perc_iibb: percIibb, perc_iva: percIva, total_comprobante: total, items: items.length, errores },
  });

  if (errores.length) return NextResponse.json({ ok: false, errores }, { status: 207 });
  return NextResponse.json({ ok: true });
}
