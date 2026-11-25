// Prueba de integración simulada de lib/scripts/procesar-comprobante.ts con un cliente Supabase falso.
// No se conecta a ninguna base. Valida el flujo y que cada RPC/tabla/columna usada exista en supabase/schema/schema.sql.
// Correr con: npm test
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import type { ComprobanteLimpio, Conciliacion } from "../lib/scripts/procesar-comprobante";
import { REPO, clienteFalso, validarContraEsquema, columnas, caso, informar, type Llamada, type Responder } from "./apoyo.mts";

const { procesarComprobante, normalizarNumero }: typeof import("../lib/scripts/procesar-comprobante") = await import(pathToFileURL(`${REPO}/lib/scripts/procesar-comprobante.ts`).href);

// --- Datos de prueba ---
const base = {
  id_proveedor: 7, tipo_comprobante: "factura_a", numero_comprobante: "2-345", fecha_comprobante: "2026-10-20",
  subtotal: 1000, total_iva: 210, total_percepciones: 0, total_comprobante: 1210,
  id_archivo_drive: "drive-abc", nombre_archivo: "fact.pdf", usuario_responsable: "Prueba",
  items: [
    { descripcion_original: "Alimento perro 15kg", cantidad: 2, precio_unitario: 300, importe_total: 600, id_producto: 11 },
    { descripcion_original: "Piedras sanitarias", cantidad: 4, precio_unitario: 100, importe_total: 400 },
  ],
};

type CompProveedor = { id_comprobante: number; tipo_comprobante: string; numero_comprobante: string; estado: string; imputa_cta_cte: boolean; cta_cte_aplicada_at: string | null };
type Escenario = {
  es_admin?: boolean; previos?: { id_comprobante: number; numero_comprobante: string }[]; movimientoExistente?: boolean;
  pendientesCta?: number; deudaNeta?: number; // respuesta de aplicar_cta_cte(p_simular)
  comprobantesProveedor?: CompProveedor[]; // lo que ve auditarSecuencia (además del comprobante 999 recién cargado)
  conciliacionError?: string; // código de error al escribir comprobantes_compra.conciliacion (p. ej. PGRST204)
  tipoComprobante?: string;
  productosExistentes?: number[]; // ids que devuelve la consulta a productos (por defecto 11 y 22)
};
function responderPara(e: Escenario): Responder {
  return (l) => {
    if (l.tipo === "rpc") switch (l.nombre) {
      case "es_admin": return { data: e.es_admin ?? true, error: null };
      case "resolver_comprobante": return { data: l.args!.p_accion === "APROBAR" ? "APROBADO" : "REVISAR", error: null };
      case "aplicar_cta_cte": return { data: { simulacion: l.args!.p_simular, comprobantes: e.pendientesCta ?? 1, ya_estaban: 0, deuda_neta: e.deudaNeta ?? 1210 }, error: null };
      // Réplica de signo_cta_cte_comprobante (tipos_comprobante.movimiento): haber = -1, debe = +1.
      case "signo_cta_cte_comprobante": return { data: /^(NOTA_CREDITO|RECIBO)/.test(String(l.args!.p_tipo)) || ["TRANSFERENCIA", "PAGO"].includes(String(l.args!.p_tipo)) ? -1 : 1, error: null };
      case "ingresar_mercaderia": return { data: 50, error: null };
      case "aplicar_costos_comprobantes": return { data: 2, error: null };
    }
    const t = l.nombre, op = l.op;
    if (t === "archivos_procesados" && op === "select") return { data: null, error: null };
    if (t === "comprobantes_compra" && op === "select" && l.filtros.some((f) => f[1] === "id_archivo_drive")) return { data: [], error: null };
    // auditarSecuencia pide estado; el chequeo de flags de aprobación pide imputa_* + cta_cte_aplicada_at.
    if (t === "comprobantes_compra" && op === "select" && l.cols?.includes("estado") && l.cols?.includes("cta_cte_aplicada_at")) {
      const propio: CompProveedor = { id_comprobante: 999, tipo_comprobante: e.tipoComprobante ?? "FACTURA_A", numero_comprobante: "0002-00000345", estado: "APROBADO", imputa_cta_cte: true, cta_cte_aplicada_at: null };
      return { data: [...(e.comprobantesProveedor ?? []), propio], error: null };
    }
    if (t === "comprobantes_compra" && op === "select" && l.cols?.includes("numero_comprobante")) return { data: e.previos ?? [], error: null };
    if (t === "comprobantes_compra" && op === "update") {
      return e.conciliacionError ? { data: null, error: { code: e.conciliacionError, message: "Could not find the 'conciliacion' column" } } : { data: null, error: null };
    }
    if (t === "productos") return { data: (e.productosExistentes ?? [11, 22]).map((id) => ({ id_producto: id })), error: null };
    if (t === "alias_producto_proveedor") return { data: [{ descripcion_original: "Piedras sanitarias", id_producto: 22 }], error: null };
    if (t === "comprobantes_compra" && op === "insert") return { data: { id_comprobante: 999, imputa_cta_cte: true, imputa_stock: true }, error: null };
    if (t === "comprobantes_compra" && op === "select") return { data: { imputa_cta_cte: true, imputa_stock: true, cta_cte_aplicada_at: null }, error: null };
    if (t === "items_compra" && op === "select") return { data: [{ id_item: 1, id_producto: 11, cantidad: 2, factor_unidad: 1 }, { id_item: 2, id_producto: 22, cantidad: 4, factor_unidad: 1 }], error: null };
    if (t === "movimientos_stock") return { data: e.movimientoExistente ? [{ id_movimiento: 5 }] : [], error: null };
    if (t === "ingresos_sin_confirmar") return { data: [], error: null };
    return { data: null, error: null };
  };
}

const rpcs = (log: Llamada[]) => log.filter((l) => l.tipo === "rpc").map((l) => l.nombre);
const escrituras = (log: Llamada[]) => log.filter((l) => l.op && l.op !== "select");

await caso("normalizarNumero rellena ceros", async () => {
  assert.equal(normalizarNumero("2-345"), "0002-00000345");
  assert.equal(normalizarNumero("0002-00000345"), "0002-00000345");
});

await caso("camino completo con aprobar=true", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true, actualizarCostos: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.pasos));
  assert.equal(r.id_comprobante, 999);
  assert.deepEqual(rpcs(log), ["es_admin", "resolver_comprobante", "aplicar_cta_cte", "signo_cta_cte_comprobante", "aplicar_cta_cte", "ingresar_mercaderia", "ingresar_mercaderia", "aplicar_costos_comprobantes"]);
  const ins = log.find((l) => l.nombre === "comprobantes_compra" && l.op === "insert")!.datos as Record<string, unknown>;
  assert.equal(ins.numero_comprobante, "0002-00000345"); assert.equal(ins.tipo_comprobante, "FACTURA_A"); assert.equal(ins.estado, "CARGADO");
  const items = log.find((l) => l.nombre === "items_compra" && l.op === "insert")!.datos as Record<string, unknown>[];
  assert.deepEqual(items.map((i) => [i.id_producto, i.estado_coincidencia]), [[11, "MANUAL"], [22, "COINCIDE"]]);
  const cta = log.filter((l) => l.nombre === "aplicar_cta_cte").map((l) => l.args!.p_simular);
  assert.deepEqual(cta, [true, false], "primero simula, después aplica");
  const ing = log.filter((l) => l.nombre === "ingresar_mercaderia").map((l) => l.args);
  assert.deepEqual(ing, [{ p_id_producto: 11, p_cantidad: 2, p_nota: "comprobante:999:item:1" }, { p_id_producto: 22, p_cantidad: 4, p_nota: "comprobante:999:item:2" }]);
  assert.deepEqual(log.find((l) => l.nombre === "aplicar_costos_comprobantes")!.args, { p_productos: [11, 22] });
});

await caso("aprobar sin confirmar costos: no aplica costos y resolver_comprobante recibe p_costo = false", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  assert.ok(!rpcs(log).includes("aplicar_costos_comprobantes"), "sin confirmación explícita no se aplican costos");
  assert.equal(log.find((l) => l.nombre === "resolver_comprobante" && l.args?.p_accion === "APROBAR")!.args!.p_costo, false);
  assert.ok(r.pasos.some((p) => p.paso === "aplicar_costos_comprobantes" && /confirmación/.test(p.detalle)));
});

await caso("aprobar con costos confirmados: resolver_comprobante recibe p_costo = true", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  await procesarComprobante(sb, structuredClone(base), { aprobar: true, actualizarCostos: true });
  validarContraEsquema(log);
  assert.equal(log.find((l) => l.nombre === "resolver_comprobante" && l.args?.p_accion === "APROBAR")!.args!.p_costo, true);
});

await caso("sin aprobar: queda CARGADO y no corre la cadena", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const r = await procesarComprobante(sb, structuredClone(base));
  validarContraEsquema(log);
  assert.equal(r.estado, "cargado");
  assert.deepEqual(rpcs(log), ["es_admin"]);
});

await caso("sesión service_role (es_admin=false): no escribe nada", async () => {
  const { sb, log } = clienteFalso(responderPara({ es_admin: false }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  assert.equal(r.estado, "sin_permiso");
  assert.equal(escrituras(log).length, 0);
});

await caso("duplicado con número sin ceros en la base", async () => {
  const { sb, log } = clienteFalso(responderPara({ previos: [{ id_comprobante: 55, numero_comprobante: "2-345" }] }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "duplicado"); assert.equal(r.id_comprobante, 55);
  assert.equal(escrituras(log).length, 0);
});

await caso("id_producto inexistente: inválido y sin escrituras", async () => {
  const { sb, log } = clienteFalso(responderPara({ productosExistentes: [22] }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "invalido");
  assert.equal(r.id_comprobante, null);
  assert.match(r.pasos.find((p) => p.paso === "validar")!.detalle, /id_producto inexistente: 11/);
  assert.equal(escrituras(log).length, 0);
});

await caso("ítem vinculado a mano registra alias para la próxima carga", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.pasos));
  const altas = log.filter((l) => l.nombre === "alias_producto_proveedor" && l.op === "upsert");
  assert.equal(altas.length, 1, "solo el ítem MANUAL; el que coincide por alias no se vuelve a registrar");
  assert.deepEqual(altas[0].datos, { id_proveedor: 7, descripcion_original: "Alimento perro 15kg", id_producto: 11, usuario_responsable: "Prueba" });
  assert.deepEqual(altas[0].opciones, { onConflict: "id_proveedor,descripcion_original", ignoreDuplicates: true });
});

await caso("producto que ya tiene alias de otra descripción: no registra alias", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const d = structuredClone(base); d.items[0].id_producto = 22; // 22 ya tiene alias de este proveedor ("Piedras sanitarias")
  const r = await procesarComprobante(sb, d, { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.pasos));
  assert.equal(log.filter((l) => l.nombre === "alias_producto_proveedor" && l.op === "upsert").length, 0);
});

await caso("no cuadra: REVISAR con nota y sin cadena", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const d = structuredClone(base); d.total_comprobante = 1500;
  const r = await procesarComprobante(sb, d, { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "en_revision");
  const res = log.find((l) => l.nombre === "resolver_comprobante")!;
  assert.equal(res.args!.p_accion, "REVISAR");
  assert.ok(!rpcs(log).includes("aplicar_cta_cte") && !rpcs(log).includes("ingresar_mercaderia"));
});

await caso("otros pendientes en cuenta corriente: no imputa, sigue el resto", async () => {
  const pendiente: CompProveedor = { id_comprobante: 950, tipo_comprobante: "FACTURA_A", numero_comprobante: "0002-00000340", estado: "APROBADO", imputa_cta_cte: true, cta_cte_aplicada_at: null };
  const { sb, log } = clienteFalso(responderPara({ pendientesCta: 3, deudaNeta: 3000, comprobantesProveedor: [pendiente] }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true, actualizarCostos: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado_con_desajuste", JSON.stringify(r.pasos));
  assert.deepEqual(log.filter((l) => l.nombre === "aplicar_cta_cte").map((l) => l.args!.p_simular), [true], "no aplica de verdad");
  assert.ok(r.pasos.find((p) => p.paso === "aplicar_cta_cte")!.aviso, "la diferencia es aviso, no error");
  // El flujo no se frena: stock y costos se completan.
  assert.equal(rpcs(log).filter((n) => n === "ingresar_mercaderia").length, 2);
  assert.ok(rpcs(log).includes("aplicar_costos_comprobantes"));
  // Conciliación registrada en la columna del comprobante 999.
  const up = log.find((l) => l.nombre === "comprobantes_compra" && l.op === "update")!;
  assert.deepEqual(up.filtros, [["eq", "id_comprobante", 999]]);
  const c = (up.datos as { conciliacion: Conciliacion }).conciliacion;
  assert.deepEqual(c.simulacion, { comprobantes: 3, ya_estaban: 0, deuda_neta: 3000 });
  assert.equal(c.esperado.deuda_neta, 1210);
  assert.deepEqual(c.pendientes_proveedor.map((p) => p.id_comprobante), [950]);
  assert.equal(c.pendientes_otros_proveedores, 1, "3 pendientes = este + 950 + 1 de otro proveedor");
  assert.ok(/registrado en comprobantes_compra\.conciliacion/i.test(r.pasos.find((p) => p.paso === "conciliacion")!.detalle));
});

await caso("auditoría de secuencia: huecos adyacentes, totales y muestra", async () => {
  const mk = (id: number, numero: string, estado = "APROBADO", aplicado: string | null = "2026-10-01"): CompProveedor =>
    ({ id_comprobante: id, tipo_comprobante: "FACTURA_A", numero_comprobante: numero, estado, imputa_cta_cte: true, cta_cte_aplicada_at: aplicado });
  const otros = [
    mk(1, "0002-00000340"), mk(2, "2-343", "CARGADO", null), mk(3, "0002-00000350"),
    mk(4, "0003-00000344"), // otro punto de venta: no cuenta para la numeración
    { ...mk(5, "0002-00000344"), tipo_comprobante: "NOTA_CREDITO_A" }, // otro tipo: numera aparte
  ];
  const { sb, log } = clienteFalso(responderPara({ deudaNeta: 900, comprobantesProveedor: otros }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  const n = (log.find((l) => l.op === "update")!.datos as { conciliacion: Conciliacion }).conciliacion.numeracion;
  assert.equal(n.punto_venta, "0002");
  assert.equal(n.anterior, "0002-00000343"); // "2-343" normalizado
  assert.equal(n.siguiente, "0002-00000350");
  assert.equal(n.huecos_adyacentes, 1 + 4); // 344 | 346..349
  assert.equal(n.huecos_total, 2 + 1 + 4); // 341,342 | 344 | 346..349
  assert.deepEqual(n.muestra_huecos, ["0002-00000341", "0002-00000342", "0002-00000344", "0002-00000346", "0002-00000347", "0002-00000348", "0002-00000349"]);
  assert.equal(r.estado, "aplicado_con_desajuste");
  const c = (log.find((l) => l.op === "update")!.datos as { conciliacion: Conciliacion }).conciliacion;
  assert.deepEqual(c.pendientes_proveedor.map((p) => [p.id_comprobante, p.motivo]), [[2, "sin aprobar (CARGADO)"]]);
  assert.ok(c.motivos.some((m) => m.includes("deuda neta simulada 900 vs 1210")));
});

await caso("sin migración aplicada (PGRST204): concilia en auditoria y completa el stock", async () => {
  const { sb, log } = clienteFalso(responderPara({ pendientesCta: 2, deudaNeta: 2420, conciliacionError: "PGRST204" }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  const au = log.find((l) => l.nombre === "auditoria" && l.op === "insert");
  assert.ok(au, "debe registrar en auditoria");
  assert.equal((au!.datos as Record<string, unknown>).accion, "CONCILIACION_CTA_CTE");
  assert.equal(rpcs(log).filter((n) => n === "ingresar_mercaderia").length, 2);
  assert.equal(r.estado, "aplicado_con_desajuste");
  assert.ok(/auditoria \(falta aplicar la migración/.test(r.pasos.find((p) => p.paso === "conciliacion")!.detalle));
});

await caso("error inesperado al conciliar: es error, pero el stock igual se completa", async () => {
  const { sb, log } = clienteFalso(responderPara({ pendientesCta: 2, deudaNeta: 2420, conciliacionError: "42501" }));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  assert.equal(r.estado, "aplicado_con_errores");
  assert.ok(!log.some((l) => l.nombre === "auditoria"), "solo usa auditoria si falta la columna");
  assert.equal(rpcs(log).filter((n) => n === "ingresar_mercaderia").length, 2);
});

await caso("nota de crédito que coincide (deuda negativa): imputa sin conciliar", async () => {
  const { sb, log } = clienteFalso(responderPara({ deudaNeta: -1210, tipoComprobante: "NOTA_CREDITO_A" }));
  const d = structuredClone(base); d.tipo_comprobante = "NOTA_CREDITO_A";
  const r = await procesarComprobante(sb, d, { aprobar: true });
  validarContraEsquema(log);
  assert.deepEqual(log.filter((l) => l.nombre === "aplicar_cta_cte").map((l) => l.args!.p_simular), [true, false]);
  assert.ok(!log.some((l) => l.op === "update"), "no hay desajuste que registrar");
  assert.equal(r.estado, "aplicado");
});

await caso("transferencia (haber): la simulación esperada resta y se imputa", async () => {
  const { sb, log } = clienteFalso(responderPara({ deudaNeta: -1210, tipoComprobante: "TRANSFERENCIA" }));
  const d = structuredClone(base); d.tipo_comprobante = "TRANSFERENCIA";
  const r = await procesarComprobante(sb, d, { aprobar: true });
  validarContraEsquema(log);
  assert.ok(log.some((l) => l.nombre === "signo_cta_cte_comprobante" && l.args!.p_tipo === "TRANSFERENCIA"), "pide el signo a la base");
  assert.deepEqual(log.filter((l) => l.nombre === "aplicar_cta_cte").map((l) => l.args!.p_simular), [true, false]);
  assert.equal(r.estado, "aplicado");
});

await caso("transferencia que la base simula como suma: no imputa", async () => {
  const { sb, log } = clienteFalso(responderPara({ deudaNeta: 1210, tipoComprobante: "TRANSFERENCIA" }));
  const d = structuredClone(base); d.tipo_comprobante = "TRANSFERENCIA";
  await procesarComprobante(sb, d, { aprobar: true });
  assert.deepEqual(log.filter((l) => l.nombre === "aplicar_cta_cte").map((l) => l.args!.p_simular), [true], "solo simula");
});

await caso("ingreso en espera (solo visible con lectorIngresos): no lo repite", async () => {
  // ingresos_sin_confirmar tiene RLS sin políticas: la sesión no ve filas, el cliente de servicio sí.
  const { sb, log } = clienteFalso(responderPara({}));
  const { sb: lector, log: logLector } = clienteFalso((l) =>
    l.nombre === "ingresos_sin_confirmar" && l.filtros.some((f) => f[2] === "comprobante:999:item:1")
      ? { data: [{ id: 7 }], error: null } : { data: [], error: null });
  await procesarComprobante(sb, structuredClone(base), { aprobar: true, lectorIngresos: lector });
  validarContraEsquema(logLector);
  assert.ok(!log.some((l) => l.nombre === "ingresos_sin_confirmar"), "la sesión no consulta esa tabla");
  assert.deepEqual(log.filter((l) => l.nombre === "ingresar_mercaderia").map((l) => l.args!.p_nota), ["comprobante:999:item:2"]);
});

await caso("stock ya ingresado: no vuelve a llamar ingresar_mercaderia", async () => {
  const { sb, log } = clienteFalso(responderPara({ movimientoExistente: true }));
  await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  assert.ok(!rpcs(log).includes("ingresar_mercaderia"));
});

await caso("entrada inválida: no llama a Supabase", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const d: ComprobanteLimpio = structuredClone(base); d.fecha_comprobante = "20/10/2026"; d.items[0].cantidad = 0;
  const r = await procesarComprobante(sb, d, { aprobar: true });
  assert.equal(r.estado, "invalido");
  assert.equal(log.length, 0);
});

await caso("control: el validador rechaza columnas y parámetros inexistentes", async () => {
  // El cargador lee schema.sql y también las tablas que crean migraciones todavía no reflejadas en él.
  assert.ok(columnas.has("productos") && columnas.has("listas_importadas"), "faltan tablas de schema.sql o de migraciones");
  assert.throws(() => validarContraEsquema([{ tipo: "from", nombre: "items_compra", op: "insert", datos: { importe: 1 }, filtros: [] }]));
  assert.throws(() => validarContraEsquema([{ tipo: "rpc", nombre: "ingresar_mercaderia", filtros: [], args: { p_producto: 1 } }]));
  assert.throws(() => validarContraEsquema([{ tipo: "rpc", nombre: "resolver_comprobante", filtros: [], args: { p_id: 1, p_accion: "APROBAR" } }]));
});

informar();
