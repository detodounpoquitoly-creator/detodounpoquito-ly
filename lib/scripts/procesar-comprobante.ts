// Procesamiento de un comprobante de compra ya extraído ("datos limpios"), pensado para correr en segundo plano.
// Basado en supabase/schema/schema.sql. Reglas que impone la base y que este script respeta:
// - aplicar_cta_cte, ingresar_mercaderia, aplicar_costos_comprobantes y resolver_comprobante validan permisos con
//   auth.uid() (es_admin / tiene_permiso): el cliente DEBE tener la sesión de un administrador. Con service_role
//   auth.uid() es null y las RPCs responden "No autorizado".
// - aplicar_cta_cte y v_costos_comprobante solo toman comprobantes en estado APROBADO.
// - aplicar_cta_cte no recibe comprobante: aplica TODOS los APROBADO pendientes (salvo id_proveedor 3).
// - ingresar_mercaderia no es idempotente: suma cada vez que se llama.
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/supabase/schema/database.types";

type Sb = SupabaseClient<Database>;

export type ItemComprobante = {
  descripcion_original: string;
  cantidad: number;
  precio_unitario: number;
  importe_total: number;
  descuento_pct?: number;
  codigo_proveedor?: string | null;
  id_producto?: number | null;
  factor_unidad?: number;
};

export type ComprobanteLimpio = {
  id_proveedor: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string; // YYYY-MM-DD
  subtotal: number;
  total_iva?: number;
  total_percepciones?: number;
  total_comprobante: number;
  items: ItemComprobante[];
  id_archivo_drive?: string | null;
  nombre_archivo?: string | null;
  usuario_responsable?: string;
};

export type OpcionesProceso = {
  // Si es false (por defecto) el comprobante queda CARGADO para revisión humana y no se ejecuta la cadena.
  aprobar?: boolean;
};

export type Paso = { paso: string; ok: boolean; detalle: string };

export type ResultadoProceso = {
  estado: "invalido" | "sin_permiso" | "duplicado" | "error" | "en_revision" | "cargado" | "aplicado" | "aplicado_con_errores";
  id_comprobante: number | null;
  pasos: Paso[];
};

const PROVEEDOR_EXCLUIDO_CTA_CTE = 3; // aplicar_cta_cte lo excluye (c.id_proveedor <> 3)

// Misma normalización que cargar_comprobante_json y la Edge Function: PPPP-NNNNNNNN.
export const normalizarNumero = (n: string) => {
  const m = String(n ?? "").match(/(\d{1,5})\D+(\d{1,8})/);
  return m ? `${m[1].padStart(4, "0")}-${m[2].padStart(8, "0")}` : String(n ?? "").trim();
};

// Tolerancia de cargar_comprobante_compra: greatest(1, total * 0.001).
const tolerancia = (total: number) => Math.max(1, Math.abs(total) * 0.001);

const finito = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function validarEntrada(d: ComprobanteLimpio): string[] {
  const e: string[] = [];
  if (!Number.isInteger(d.id_proveedor) || d.id_proveedor <= 0) e.push("id_proveedor inválido");
  const tipo = (d.tipo_comprobante ?? "").trim();
  if (!tipo || tipo.length > 20) e.push("tipo_comprobante vacío o de más de 20 caracteres");
  const num = normalizarNumero(d.numero_comprobante);
  if (!num || num.length > 30) e.push("numero_comprobante vacío o de más de 30 caracteres");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_comprobante ?? "") || Number.isNaN(Date.parse(d.fecha_comprobante))) e.push("fecha_comprobante debe ser YYYY-MM-DD");
  for (const k of ["subtotal", "total_comprobante"] as const) if (!finito(d[k])) e.push(`${k} no es un número`);
  for (const k of ["total_iva", "total_percepciones"] as const) if (d[k] !== undefined && !finito(d[k])) e.push(`${k} no es un número`);
  if ((d.usuario_responsable ?? "").length > 150) e.push("usuario_responsable de más de 150 caracteres");
  if (!Array.isArray(d.items) || d.items.length === 0) e.push("el comprobante no tiene ítems");
  (d.items ?? []).forEach((it, i) => {
    const p = `ítem ${i + 1}`;
    if (!it.descripcion_original?.trim() || it.descripcion_original.length > 250) e.push(`${p}: descripción vacía o de más de 250 caracteres`);
    if ((it.codigo_proveedor ?? "").length > 50) e.push(`${p}: código de más de 50 caracteres`);
    if (!finito(it.cantidad) || it.cantidad <= 0) e.push(`${p}: cantidad debe ser mayor a 0`);
    if (!finito(it.precio_unitario) || !finito(it.importe_total)) e.push(`${p}: precio o importe no numérico`);
    if (it.factor_unidad !== undefined && (!finito(it.factor_unidad) || it.factor_unidad <= 0)) e.push(`${p}: factor_unidad debe ser mayor a 0`);
    if (it.id_producto != null && (!Number.isInteger(it.id_producto) || it.id_producto <= 0)) e.push(`${p}: id_producto inválido`);
  });
  return e;
}

async function registrarArchivo(sb: Sb, d: ComprobanteLimpio, num: string, estado: "revision" | "procesado", idComp: number) {
  if (!d.id_archivo_drive) return;
  const tipo = d.tipo_comprobante.toUpperCase();
  // archivos_procesados_tipo_documento_check: factura | pago | remito | no_valido | otro
  const tipoDoc = tipo === "REMITO" ? "remito" : tipo.startsWith("FACTURA") ? "factura" : "otro";
  await sb.from("archivos_procesados").upsert({
    id_archivo_drive: d.id_archivo_drive, nombre: d.nombre_archivo ?? d.id_archivo_drive, tipo_documento: tipoDoc,
    numero_comprobante: num, fecha_documento: d.fecha_comprobante, estado, id_proveedor: d.id_proveedor, id_comprobante: idComp,
  }, { onConflict: "id_archivo_drive" });
}

export async function procesarComprobante(cliente: SupabaseClient, d: ComprobanteLimpio, op: OpcionesProceso = {}): Promise<ResultadoProceso> {
  const sb = cliente as unknown as Sb;
  const pasos: Paso[] = [];
  const paso = (p: string, ok: boolean, detalle: string) => { pasos.push({ paso: p, ok, detalle }); return ok; };

  // 1. Datos de entrada: nada se escribe si no son válidos.
  const errores = validarEntrada(d);
  if (errores.length) { paso("validar", false, errores.join("; ")); return { estado: "invalido", id_comprobante: null, pasos }; }
  const tipo = d.tipo_comprobante.trim().toUpperCase();
  const num = normalizarNumero(d.numero_comprobante);
  const usuario = d.usuario_responsable?.trim() || "auto-proceso";

  // 2. Permisos: las RPCs de la cadena exigen sesión de administrador.
  const adm = await sb.rpc("es_admin");
  if (adm.error || !adm.data) {
    paso("permisos", false, adm.error?.message ?? "La sesión no es de administrador (con service_role auth.uid() es null).");
    return { estado: "sin_permiso", id_comprobante: null, pasos };
  }

  // 3. Duplicados: por archivo de Drive y por (proveedor, tipo, número normalizado).
  if (d.id_archivo_drive) {
    const [arch, comp] = await Promise.all([
      sb.from("archivos_procesados").select("estado, id_comprobante").eq("id_archivo_drive", d.id_archivo_drive).maybeSingle(),
      sb.from("comprobantes_compra").select("id_comprobante").eq("id_archivo_drive", d.id_archivo_drive).limit(1),
    ]);
    const idPrevio = comp.data?.[0]?.id_comprobante ?? (arch.data?.estado === "procesado" ? arch.data.id_comprobante : null);
    if (idPrevio != null || arch.data?.estado === "procesado") {
      paso("duplicado", false, `El archivo ${d.id_archivo_drive} ya fue procesado.`);
      return { estado: "duplicado", id_comprobante: idPrevio, pasos };
    }
  }
  const previos = await sb.from("comprobantes_compra").select("id_comprobante, numero_comprobante")
    .eq("id_proveedor", d.id_proveedor).eq("tipo_comprobante", tipo);
  if (previos.error) { paso("duplicado", false, previos.error.message); return { estado: "error", id_comprobante: null, pasos }; }
  const dup = previos.data.find((c) => normalizarNumero(c.numero_comprobante) === num);
  if (dup) { paso("duplicado", false, `Ya existe ${tipo} ${num} para el proveedor (id ${dup.id_comprobante}).`); return { estado: "duplicado", id_comprobante: dup.id_comprobante, pasos }; }
  paso("duplicado", true, "Sin duplicados.");

  // 4. Vincular ítems sin producto con alias exactos (alias_proveedor_descripcion_unica es exacta).
  const alias = await sb.from("alias_producto_proveedor").select("descripcion_original, id_producto").eq("id_proveedor", d.id_proveedor);
  const porDesc = new Map((alias.data ?? []).map((a) => [a.descripcion_original, a.id_producto]));
  const items = d.items.map((it) => {
    const desc = it.descripcion_original.trim();
    const idAlias = it.id_producto ? null : porDesc.get(desc) ?? null;
    return {
      it, desc, id_producto: it.id_producto ?? idAlias,
      estado: it.id_producto ? "MANUAL" : idAlias ? "COINCIDE" : "SIN_COINCIDENCIA",
    };
  });

  // 5. Alta del comprobante (CARGADO) e ítems. El trigger trg_imputa_cta_cte calcula imputa_cta_cte / imputa_stock.
  const ins = await sb.from("comprobantes_compra").insert({
    id_proveedor: d.id_proveedor, tipo_comprobante: tipo, numero_comprobante: num, fecha_comprobante: d.fecha_comprobante,
    subtotal: d.subtotal, total_iva: d.total_iva ?? 0, total_percepciones: d.total_percepciones ?? 0,
    total_comprobante: d.total_comprobante, estado: "CARGADO", usuario_responsable: usuario, id_archivo_drive: d.id_archivo_drive ?? null,
  }).select("id_comprobante, imputa_cta_cte, imputa_stock").single();
  if (ins.error) {
    const esDup = ins.error.code === "23505";
    paso("alta", false, esDup ? "Duplicado detectado por la base (otro proceso lo cargó)." : ins.error.message);
    return { estado: esDup ? "duplicado" : "error", id_comprobante: null, pasos };
  }
  const idComp = ins.data.id_comprobante;
  // resolver_comprobante tiene dos sobrecargas; pasar p_cta_cte/p_stock elige la de 5 parámetros (si no, PostgREST
  // no puede decidir). Se envían los valores que calculó trg_imputa_cta_cte, así no se modifican.
  const imputa = { p_cta_cte: ins.data.imputa_cta_cte, p_stock: ins.data.imputa_stock };
  const insItems = await sb.from("items_compra").insert(items.map(({ it, desc, id_producto, estado }) => ({
    id_comprobante: idComp, id_producto, codigo_proveedor: it.codigo_proveedor ?? null, descripcion_original: desc,
    cantidad: it.cantidad, precio_unitario: it.precio_unitario, descuento_pct: it.descuento_pct ?? 0,
    importe_total: it.importe_total, factor_unidad: it.factor_unidad ?? 1, estado_coincidencia: estado,
  })));
  if (insItems.error) {
    // items_compra_id_comprobante_fkey es ON DELETE CASCADE: se borra el comprobante para no dejarlo a medias.
    await sb.from("comprobantes_compra").delete().eq("id_comprobante", idComp);
    paso("alta", false, "Ítems rechazados, se deshizo el comprobante: " + insItems.error.message);
    return { estado: "error", id_comprobante: null, pasos };
  }
  paso("alta", true, `Comprobante ${idComp} con ${items.length} ítems.`);

  // 6. Controles de cuadre (mismos criterios que cargar_comprobante_compra). Si fallan, va a revisión.
  const tol = tolerancia(d.total_comprobante);
  const sumaTot = d.subtotal + (d.total_iva ?? 0) + (d.total_percepciones ?? 0);
  const sumaItems = d.items.reduce((s, i) => s + i.importe_total, 0);
  const sinProducto = items.filter((i) => !i.id_producto).length;
  const problemas = [
    Math.abs(sumaTot - d.total_comprobante) > tol && `subtotal+IVA+percepciones=${sumaTot.toFixed(2)} vs total=${d.total_comprobante}`,
    Math.abs(sumaItems - d.subtotal) > tol && `ítems=${sumaItems.toFixed(2)} vs subtotal=${d.subtotal}`,
    sinProducto > 0 && `${sinProducto} ítems sin producto vinculado`,
  ].filter(Boolean) as string[];
  if (problemas.length) {
    const r = await sb.rpc("resolver_comprobante", { p_id: idComp, p_accion: "REVISAR", p_nota: "Proceso automático: " + problemas.join("; "), ...imputa });
    paso("controles", false, problemas.join("; ") + (r.error ? ` (no se pudo marcar REVISAR: ${r.error.message})` : ""));
    await registrarArchivo(sb, d, num, "revision", idComp);
    return { estado: "en_revision", id_comprobante: idComp, pasos };
  }
  paso("controles", true, "Totales e ítems cuadran; todos los ítems tienen producto.");
  await registrarArchivo(sb, d, num, "procesado", idComp);

  if (!op.aprobar) {
    paso("aprobar", false, "Aprobación automática desactivada: queda CARGADO para revisión.");
    return { estado: "cargado", id_comprobante: idComp, pasos };
  }

  // 7. Aprobación: requisito de aplicar_cta_cte y de v_costos_comprobante.
  const apr = await sb.rpc("resolver_comprobante", { p_id: idComp, p_accion: "APROBAR", p_nota: "Aprobado por proceso automático", ...imputa });
  if (apr.error) { paso("aprobar", false, apr.error.message); return { estado: "error", id_comprobante: idComp, pasos }; }
  const flags = await sb.from("comprobantes_compra").select("imputa_cta_cte, imputa_stock").eq("id_comprobante", idComp).single();
  if (flags.error) { paso("aprobar", false, flags.error.message); return { estado: "error", id_comprobante: idComp, pasos }; }
  paso("aprobar", true, `APROBADO (cta cte: ${flags.data.imputa_cta_cte ? "sí" : "no"}, stock: ${flags.data.imputa_stock ? "sí" : "no"}).`);

  // 8. Cuenta corriente: solo si el único pendiente global es este comprobante (aplicar_cta_cte es global).
  if (!flags.data.imputa_cta_cte) paso("aplicar_cta_cte", true, "No imputa a cuenta corriente.");
  else if (d.id_proveedor === PROVEEDOR_EXCLUIDO_CTA_CTE) paso("aplicar_cta_cte", true, "aplicar_cta_cte excluye al proveedor 3.");
  else {
    const sim = await sb.rpc("aplicar_cta_cte", { p_simular: true });
    const s = sim.data as { comprobantes?: number; ya_estaban?: number } | null;
    const pendientes = (s?.comprobantes ?? 0) + (s?.ya_estaban ?? 0);
    if (sim.error) paso("aplicar_cta_cte", false, sim.error.message);
    else if (pendientes !== 1) paso("aplicar_cta_cte", false, `Hay ${pendientes} comprobantes pendientes de imputar; aplicalos juntos desde /admin/ingreso/aplicar-cta-cte.`);
    else {
      const real = await sb.rpc("aplicar_cta_cte", { p_simular: false });
      paso("aplicar_cta_cte", !real.error, real.error?.message ?? `Imputado: ${JSON.stringify(real.data)}`);
    }
  }

  // 9. Stock por ítem, con marca en la nota para no ingresar dos veces (ingresar_mercaderia no es idempotente).
  if (!flags.data.imputa_stock) paso("ingresar_mercaderia", true, "No imputa a stock.");
  else {
    const filas = await sb.from("items_compra").select("id_item, id_producto, cantidad, factor_unidad").eq("id_comprobante", idComp);
    for (const f of filas.data ?? []) {
      if (!f.id_producto) continue;
      const marca = `comprobante:${idComp}:item:${f.id_item}`;
      const [mov, espera] = await Promise.all([
        sb.from("movimientos_stock").select("id_movimiento").eq("referencia_id", marca).limit(1),
        sb.from("ingresos_sin_confirmar").select("id").eq("nota", marca).limit(1),
      ]);
      if (mov.data?.length || espera.data?.length) { paso("ingresar_mercaderia", true, `${marca}: ya ingresado.`); continue; }
      // v_costos_comprobante divide el costo por factor_unidad: las unidades de stock son cantidad * factor_unidad.
      const cant = Number(f.cantidad) * Number(f.factor_unidad);
      const r = await sb.rpc("ingresar_mercaderia", { p_id_producto: f.id_producto, p_cantidad: cant, p_nota: marca });
      paso("ingresar_mercaderia", !r.error, r.error ? `${marca}: ${r.error.message}` : `${marca}: +${cant} (stock ${r.data}).`);
    }
  }

  // 10. Costos: v_costos_comprobante excluye NOTA_%; toma el último comprobante APROBADO de cada producto.
  if (tipo.startsWith("NOTA_")) paso("aplicar_costos_comprobantes", true, "Las notas no actualizan costos.");
  else {
    const ids = [...new Set(items.map((i) => i.id_producto).filter((x): x is number => !!x))];
    const r = await sb.rpc("aplicar_costos_comprobantes", { p_productos: ids });
    paso("aplicar_costos_comprobantes", !r.error, r.error?.message ?? `${r.data} costos actualizados de ${ids.length} productos.`);
  }

  return { estado: pasos.every((p) => p.ok) ? "aplicado" : "aplicado_con_errores", id_comprobante: idComp, pasos };
}

// Ejecuta el proceso después de enviar la respuesta (next/server `after`). Usar dentro de un Route Handler o
// Server Function con el cliente de la sesión del administrador (supabaseServer / usuarioActual().sb).
// El resultado queda en la tabla auditoria (modulo COMPRAS).
export function procesarEnSegundoPlano(cliente: SupabaseClient, d: ComprobanteLimpio, op: OpcionesProceso = {}) {
  after(async () => {
    let res: ResultadoProceso;
    try { res = await procesarComprobante(cliente, d, op); }
    catch (e) { res = { estado: "error", id_comprobante: null, pasos: [{ paso: "excepcion", ok: false, detalle: String(e) }] }; }
    const sb = cliente as unknown as Sb;
    const { error } = await sb.from("auditoria").insert({
      modulo: "COMPRAS", accion: "PROCESAR_COMPROBANTE",
      descripcion: `${d.tipo_comprobante} ${d.numero_comprobante} (proveedor ${d.id_proveedor}): ${res.estado}`.slice(0, 1000),
      usuario_responsable: (d.usuario_responsable?.trim() || "auto-proceso").slice(0, 150),
      datos_nuevos: res as unknown as Database["public"]["Tables"]["auditoria"]["Insert"]["datos_nuevos"],
    });
    if (error) console.error("procesar-comprobante: no se pudo auditar", error.message, res);
  });
}
