// Procesamiento de un comprobante de compra ya extraído ("datos limpios"), pensado para correr en segundo plano.
// Basado en supabase/schema/schema.sql. Reglas que impone la base y que este script respeta:
// - Aprobar = SÍ/NO va solo por aprobar_comprobante (paso 3), que aplica cuenta, stock y costo según la regla.
// - aprobar_comprobante, aplicar_cta_cte e ingresar_mercaderia validan permisos con
//   auth.uid() (es_admin / tiene_permiso): el cliente DEBE tener la sesión de un administrador. Con service_role
//   auth.uid() es null y las RPCs responden "No autorizado".
// - aplicar_cta_cte y v_costos_comprobante solo toman comprobantes en estado APROBADO.
// - aplicar_cta_cte no recibe comprobante: aplica TODOS los APROBADO pendientes (sin exclusión por proveedor).
// - ingresar_mercaderia no es idempotente: suma cada vez que se llama.
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/supabase/schema/database.types";
import { cuadreItems } from "@/lib/comprobante-cuadre";

type Sb = SupabaseClient<Database>;
// La función no existe todavía en la base (migración sin correr).
const SIN_FUNCION = new Set(["PGRST202", "42883"]);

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
  // Cliente para LEER ingresos_sin_confirmar, que tiene RLS sin políticas (solo lo usan funciones SECURITY DEFINER):
  // con la sesión del usuario siempre da vacío y el control de ingresos repetidos no vería nada. Las rutas pasan
  // supabaseAdmin() después de verificar que quien llama es administrador. Solo se usa para esa lectura.
  lectorIngresos?: SupabaseClient;
  // Sin uso desde el paso 3: el costo lo decide la regla del proveedor + tipo (aprobar_comprobante).
  actualizarCostos?: boolean;
  // Productos cuyo costo no se actualiza aunque el comprobante se apruebe (línea marcada como "Descartar").
  productosSinCosto?: number[];
};

// aviso: no se completó pero no es un error (p. ej. desajuste de cuenta corriente conciliado); el flujo sigue.
export type Paso = { paso: string; ok: boolean; detalle: string; aviso?: boolean };

export type ResultadoProceso = {
  estado: "invalido" | "sin_permiso" | "duplicado" | "error" | "en_revision" | "cargado" | "aplicado" | "aplicado_con_desajuste" | "aplicado_con_errores";
  id_comprobante: number | null;
  pasos: Paso[];
};

type Simulacion = { comprobantes: number; ya_estaban: number; deuda_neta: number };

// Se guarda en comprobantes_compra.conciliacion (migración 20261023_conciliacion_comprobantes) o, si la columna
// todavía no existe, en auditoria.datos_nuevos.
export type Conciliacion = {
  detectado_en: string;
  motivos: string[];
  simulacion: Simulacion;
  esperado: { comprobantes: 1; ya_estaban: 0; deuda_neta: number };
  numeracion: {
    tipo_comprobante: string;
    punto_venta: string | null;
    numero: string;
    anterior: string | null; // número cargado inmediatamente anterior (mismo tipo y punto de venta)
    siguiente: string | null;
    huecos_adyacentes: number; // números sin cargar entre el anterior y este, y entre este y el siguiente
    huecos_total: number; // números sin cargar en todo el rango cargado de ese punto de venta
    muestra_huecos: string[];
    advertencia: string;
  };
  // Comprobantes del proveedor que explican una diferencia: sin aprobar, o aprobados y sin imputar.
  pendientes_proveedor: { id_comprobante: number; tipo_comprobante: string; numero_comprobante: string; estado: string; motivo: string }[];
  pendientes_otros_proveedores: number;
};

const MUESTRA_HUECOS = 20;

const partesNumero = (n: string) => {
  const m = normalizarNumero(n).match(/^(\d{4,5})-(\d{8})$/);
  return m ? { pv: m[1], nro: Number(m[2]) } : null;
};
const formatearNumero = (pv: string, nro: number) => `${pv}-${String(nro).padStart(8, "0")}`;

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
  // Sin ítems es válido (comprobante sin detalle): no imputa stock ni costos y el control de suma no aplica.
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

// Analiza la numeración del proveedor y sus comprobantes pendientes para explicar un desajuste de cuenta corriente.
export async function auditarSecuencia(sb: Sb, idProv: number, tipo: string, num: string, idComp: number, sim: Simulacion, esperado: number): Promise<Conciliacion> {
  const { data } = await sb.from("comprobantes_compra")
    .select("id_comprobante, tipo_comprobante, numero_comprobante, estado, imputa_cta_cte, cta_cte_aplicada_at")
    .eq("id_proveedor", idProv);
  const comps = data ?? [];

  // Numeración: mismo tipo y punto de venta (cada tipo de comprobante numera por separado).
  const actual = partesNumero(num);
  const nros = actual
    ? [...new Set(comps.filter((c) => c.tipo_comprobante === tipo).map((c) => partesNumero(c.numero_comprobante))
        .filter((p): p is { pv: string; nro: number } => !!p && p.pv === actual.pv).map((p) => p.nro).concat(actual.nro))].sort((a, b) => a - b)
    : [];
  let huecosTotal = 0;
  const muestra: string[] = [];
  for (let i = 1; i < nros.length; i++) {
    const faltan = nros[i] - nros[i - 1] - 1;
    huecosTotal += faltan;
    for (let n = nros[i - 1] + 1; n < nros[i] && muestra.length < MUESTRA_HUECOS; n++) muestra.push(formatearNumero(actual!.pv, n));
  }
  const pos = actual ? nros.indexOf(actual.nro) : -1;
  const anterior = pos > 0 ? nros[pos - 1] : null;
  const siguiente = pos >= 0 && pos < nros.length - 1 ? nros[pos + 1] : null;
  const adyacentes = actual ? (anterior !== null ? actual.nro - anterior - 1 : 0) + (siguiente !== null ? siguiente - actual.nro - 1 : 0) : 0;

  const pendientes = comps.filter((c) => c.id_comprobante !== idComp).flatMap((c) => {
    if (["CARGADO", "REVISAR", "PENDIENTE"].includes(c.estado)) return [{ ...c, motivo: `sin aprobar (${c.estado})` }];
    if (c.estado === "APROBADO" && c.imputa_cta_cte && !c.cta_cte_aplicada_at) return [{ ...c, motivo: "aprobado sin imputar a cuenta corriente" }];
    return [];
  });
  const pendientesAprobados = pendientes.filter((p) => p.estado === "APROBADO").length;

  const motivos: string[] = [];
  if (sim.comprobantes + sim.ya_estaban !== 1) motivos.push(`la simulación encontró ${sim.comprobantes + sim.ya_estaban} comprobantes pendientes de imputar (se esperaba solo este)`);
  if (sim.ya_estaban > 0) motivos.push(`${sim.ya_estaban} ya tienen un movimiento con el mismo número de referencia`);
  if (Math.abs(sim.deuda_neta - esperado) > 0.005) motivos.push(`deuda neta simulada ${sim.deuda_neta} vs ${esperado} de este comprobante`);
  if (adyacentes > 0) motivos.push(`${adyacentes} números sin cargar junto a este comprobante`);

  return {
    detectado_en: new Date().toISOString(),
    motivos,
    simulacion: sim,
    esperado: { comprobantes: 1, ya_estaban: 0, deuda_neta: esperado },
    numeracion: {
      tipo_comprobante: tipo, punto_venta: actual?.pv ?? null, numero: num,
      anterior: anterior !== null ? formatearNumero(actual!.pv, anterior) : null,
      siguiente: siguiente !== null ? formatearNumero(actual!.pv, siguiente) : null,
      huecos_adyacentes: adyacentes, huecos_total: huecosTotal, muestra_huecos: muestra,
      advertencia: "El proveedor numera por punto de venta para todos sus clientes: un hueco puede ser una factura a otro cliente y no un comprobante faltante. Confirmar contra el resumen de cuenta del proveedor.",
    },
    pendientes_proveedor: pendientes.map((p) => ({ id_comprobante: p.id_comprobante, tipo_comprobante: p.tipo_comprobante, numero_comprobante: p.numero_comprobante, estado: p.estado, motivo: p.motivo })),
    // aplicar_cta_cte es global: lo que la simulación cuenta y no es de este proveedor.
    pendientes_otros_proveedores: Math.max(0, sim.comprobantes + sim.ya_estaban - 1 - pendientesAprobados),
  };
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

  // 4b. Todo id_producto (del formulario o del alias) debe existir: si no, el alta fallaría recién al insertar los
  // ítems, con un error de clave foránea. Se valida antes de escribir nada.
  const idsProd = [...new Set(items.map((i) => i.id_producto).filter((x): x is number => x != null))];
  if (idsProd.length) {
    const prods = await sb.from("productos").select("id_producto").in("id_producto", idsProd);
    if (prods.error) { paso("validar", false, prods.error.message); return { estado: "error", id_comprobante: null, pasos }; }
    const existen = new Set((prods.data ?? []).map((p) => p.id_producto));
    const faltan = idsProd.filter((id) => !existen.has(id));
    if (faltan.length) { paso("validar", false, `id_producto inexistente: ${faltan.join(", ")}`); return { estado: "invalido", id_comprobante: null, pasos }; }
  }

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
  const insItems = items.length === 0 ? { error: null } : await sb.from("items_compra").insert(items.map(({ it, desc, id_producto, estado }) => ({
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

  // 5b. Alias: un ítem vinculado a mano (MANUAL) enseña al proveedor para la próxima carga. No pisa alias existentes:
  // (id_proveedor, descripcion_original) y (id_producto, id_proveedor) son únicos, así que se omite si ya hay alias
  // para la descripción o para el producto. Cada alta es independiente: un fallo no corta el proceso.
  const yaAliados = new Set((alias.data ?? []).map((a) => a.id_producto));
  const fallosAlias: string[] = [];
  let altasAlias = 0;
  for (const i of items) {
    if (i.estado !== "MANUAL" || i.id_producto == null || porDesc.has(i.desc) || yaAliados.has(i.id_producto)) continue;
    yaAliados.add(i.id_producto);
    const r = await sb.from("alias_producto_proveedor").upsert(
      { id_proveedor: d.id_proveedor, descripcion_original: i.desc, id_producto: i.id_producto, usuario_responsable: usuario.slice(0, 100) },
      { onConflict: "id_proveedor,descripcion_original", ignoreDuplicates: true },
    );
    if (r.error) fallosAlias.push(`"${i.desc}": ${r.error.message}`);
    else altasAlias++;
  }
  if (fallosAlias.length) paso("alias", false, `No se registraron alias: ${fallosAlias.join("; ")}`);
  else if (altasAlias) paso("alias", true, `${altasAlias} alias nuevos para próximas cargas.`);

  // 6. Controles de cuadre (mismos criterios que cargar_comprobante_compra). Si fallan, va a revisión.
  const tol = tolerancia(d.total_comprobante);
  const sumaTot = d.subtotal + (d.total_iva ?? 0) + (d.total_percepciones ?? 0);
  const cuadre = cuadreItems(d.items, d.subtotal, tol);
  const sumaItems = cuadre.suma;
  const sinProducto = items.filter((i) => !i.id_producto).length;
  const problemas = [
    Math.abs(sumaTot - d.total_comprobante) > tol && `subtotal+IVA+percepciones=${sumaTot.toFixed(2)} vs total=${d.total_comprobante}`,
    d.items.length > 0 && !cuadre.ok && `ítems=${sumaItems.toFixed(2)} vs subtotal=${d.subtotal}`,
    sinProducto > 0 && `${sinProducto} ítems sin producto vinculado`,
  ].filter(Boolean) as string[];
  if (problemas.length) {
    // Aprobar = NO (aprobar_comprobante): queda en REVISAR sin efectos. Sin la migración, se marca REVISAR a mano.
    const notaRev = "Proceso automático: " + problemas.join("; ");
    let r: { error: { message: string; code?: string } | null } = await sb.rpc("aprobar_comprobante", { p_id: idComp, p_aprobar: false, p_nota: notaRev });
    if (r.error && SIN_FUNCION.has(r.error.code ?? "")) r = await sb.from("comprobantes_compra").update({ estado: "REVISAR", nota_revision: notaRev }).eq("id_comprobante", idComp);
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

  // 7. Aprobar = SÍ: aprobar_comprobante (supabase/migrations/20261129_aprobar_unico.sql) es la única función que
  // aplica cuenta corriente, stock (marca comprobante:<id>:item:<id>) y costo, según regla_impacto_proveedor.accion_*.
  // Todo o nada. productosSinCosto: renglones marcados "Descartar" (su costo no se toca).
  const apr = await sb.rpc("aprobar_comprobante", {
    p_id: idComp, p_aprobar: true, p_nota: "Aprobado por proceso automático",
    p_sin_costo: [...new Set(op.productosSinCosto ?? [])],
  });
  if (apr.error) {
    if (SIN_FUNCION.has(apr.error.code ?? "")) {
      paso("aprobar", false, `Falta correr en Supabase supabase/migrations/20261129_aprobar_unico.sql: queda CARGADO, sin efectos.`);
      return { estado: "cargado", id_comprobante: idComp, pasos };
    }
    paso("aprobar", false, apr.error.message);
    return { estado: "error", id_comprobante: idComp, pasos };
  }
  const res = (apr.data ?? {}) as {
    regla?: boolean; accion_cta_cte?: string; accion_stock?: string; accion_costo?: string;
    cta_cte?: { comprobantes?: number; ya_estaban?: number } | null; stock_aplicados?: number; stock_ya_estaban?: number;
    costos_aplicados?: number; bajas?: unknown[];
  };
  paso("aprobar", true, `APROBADO (regla: ${res.regla ? `cta ${res.accion_cta_cte}, stock ${res.accion_stock}, costo ${res.accion_costo}` : "sin regla, sin efectos"}).`);
  paso("aplicar_cta_cte", true, res.accion_cta_cte && res.accion_cta_cte !== "sin_accion"
    ? (res.cta_cte?.comprobantes ? "Imputado a cuenta corriente." : res.cta_cte?.ya_estaban ? "Ya estaba imputado." : "Sin movimiento de cuenta corriente.")
    : "No imputa a cuenta corriente.");
  paso("ingresar_mercaderia", true, res.accion_stock && res.accion_stock !== "sin_accion"
    ? `Stock (${res.accion_stock}): ${res.stock_aplicados ?? 0} renglón(es)${res.stock_ya_estaban ? `, ${res.stock_ya_estaban} ya estaban` : ""}.`
    : "No imputa a stock.");
  paso("costos", true, res.accion_costo === "suma"
    ? `${res.costos_aplicados ?? 0} costos actualizados (suben o eran nuevos).${res.bajas?.length ? ` ${res.bajas.length} bajan: decidir en el panel.` : ""}`
    : "La regla no aplica costos.");

  const estado = pasos.some((p) => !p.ok && !p.aviso) ? "aplicado_con_errores" : pasos.some((p) => p.aviso) ? "aplicado_con_desajuste" : "aplicado";
  return { estado, id_comprobante: idComp, pasos };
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
