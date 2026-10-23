// Prueba de integración simulada de lib/scripts/procesar-comprobante.ts con un cliente Supabase falso.
// No se conecta a ninguna base. Valida el flujo y que cada RPC/tabla/columna usada exista en supabase/schema/schema.sql.
// Correr con: npm test
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComprobanteLimpio, Conciliacion } from "../lib/scripts/procesar-comprobante";

// Raíz del repo relativa a este archivo (tests/), para que corra en cualquier máquina.
const REPO = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");
const { procesarComprobante, normalizarNumero }: typeof import("../lib/scripts/procesar-comprobante") = await import(pathToFileURL(`${REPO}/lib/scripts/procesar-comprobante.ts`).href);

// --- Esquema real: columnas por tabla/vista y parámetros por función ---
const sql = readFileSync(`${REPO}/supabase/schema/schema.sql`, "utf8").replace(/\r\n/g, "\n");
const columnas = new Map<string, Set<string>>();
for (const m of sql.matchAll(/CREATE TABLE public\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
  columnas.set(m[1], new Set(m[2].split("\n").map((l) => l.trim()).filter((l) => !l.startsWith("CONSTRAINT")).map((l) => l.split(" ")[0])));
}
// Columnas que agregan migraciones del repo todavía no reflejadas en schema.sql (p. ej. conciliacion).
const pendientesMigracion = new Set<string>();
for (const f of readdirSync(`${REPO}/supabase/migrations`).filter((x) => x.endsWith(".sql"))) {
  const m = readFileSync(`${REPO}/supabase/migrations/${f}`, "utf8");
  for (const a of m.matchAll(/alter table public\.(\w+) add column if not exists (\w+)/gi)) {
    if (!columnas.get(a[1])?.has(a[2])) { columnas.get(a[1])?.add(a[2]); pendientesMigracion.add(`${a[1]}.${a[2]} (${f})`); }
  }
}
const params = new Map<string, Set<string>[]>();
for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(([^)]*)\)/g)) {
  const p = new Set(m[2].split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean));
  params.set(m[1], [...(params.get(m[1]) ?? []), p]);
}

// --- Cliente falso: registra todo y responde según el escenario ---
type Llamada = { tipo: "from" | "rpc"; nombre: string; op?: string; cols?: string; datos?: unknown; filtros: [string, string, unknown][]; args?: Record<string, unknown> };
type Responder = (l: Llamada) => { data: unknown; error: null | { message: string; code?: string } };

function clienteFalso(responder: Responder) {
  const log: Llamada[] = [];
  const builder = (l: Llamada) => {
    const b: Record<string, unknown> = {
      select(cols = "*") { if (!l.op) l.op = "select"; l.cols = cols; return b; },
      insert(d: unknown) { l.op = "insert"; l.datos = d; return b; },
      upsert(d: unknown) { l.op = "upsert"; l.datos = d; return b; },
      update(d: unknown) { l.op = "update"; l.datos = d; return b; },
      delete() { l.op = "delete"; return b; },
      eq(c: string, v: unknown) { l.filtros.push(["eq", c, v]); return b; },
      limit() { return b; }, maybeSingle() { return b; }, single() { return b; },
      then(ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) { log.push(l); return Promise.resolve(responder(l)).then(ok, ko); },
    };
    return b;
  };
  const sb = {
    from: (t: string) => builder({ tipo: "from", nombre: t, filtros: [] }),
    rpc: (n: string, args?: Record<string, unknown>) => { const l: Llamada = { tipo: "rpc", nombre: n, filtros: [], args }; log.push(l); return Promise.resolve(responder(l)); },
  };
  return { sb: sb as unknown as SupabaseClient, log };
}

// Comprueba contra el esquema cada llamada registrada.
function validarContraEsquema(log: Llamada[]) {
  for (const l of log) {
    if (l.tipo === "rpc") {
      const firmas = params.get(l.nombre);
      assert.ok(firmas, `RPC inexistente en el esquema: ${l.nombre}`);
      const usados = Object.keys(l.args ?? {});
      const firma = firmas!.find((f) => usados.every((u) => f.has(u)));
      assert.ok(firma, `${l.nombre}: parámetros ${usados} no coinciden con ninguna firma`);
      if (l.nombre === "resolver_comprobante") assert.ok(usados.includes("p_cta_cte") && usados.includes("p_stock"), "resolver_comprobante sin p_cta_cte/p_stock es ambiguo entre sobrecargas");
      continue;
    }
    const cols = columnas.get(l.nombre);
    assert.ok(cols, `Tabla inexistente en el esquema: ${l.nombre}`);
    const nombresCols = [
      ...(l.cols && l.cols !== "*" ? l.cols.split(",").map((c) => c.trim()) : []),
      ...l.filtros.map((f) => f[1]),
      ...(l.datos ? (Array.isArray(l.datos) ? l.datos : [l.datos]).flatMap((r) => Object.keys(r as object)) : []),
    ];
    for (const c of nombresCols) assert.ok(cols!.has(c), `${l.nombre}.${c} no existe en el esquema`);
  }
}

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
};
function responderPara(e: Escenario): Responder {
  return (l) => {
    if (l.tipo === "rpc") switch (l.nombre) {
      case "es_admin": return { data: e.es_admin ?? true, error: null };
      case "resolver_comprobante": return { data: l.args!.p_accion === "APROBAR" ? "APROBADO" : "REVISAR", error: null };
      case "aplicar_cta_cte": return { data: { simulacion: l.args!.p_simular, comprobantes: e.pendientesCta ?? 1, ya_estaban: 0, deuda_neta: e.deudaNeta ?? 1210 }, error: null };
      case "ingresar_mercaderia": return { data: 50, error: null };
      case "aplicar_costos_comprobantes": return { data: 2, error: null };
    }
    const t = l.nombre, op = l.op;
    if (t === "archivos_procesados" && op === "select") return { data: null, error: null };
    if (t === "comprobantes_compra" && op === "select" && l.filtros.some((f) => f[1] === "id_archivo_drive")) return { data: [], error: null };
    if (t === "comprobantes_compra" && op === "select" && l.cols?.includes("cta_cte_aplicada_at")) {
      const propio: CompProveedor = { id_comprobante: 999, tipo_comprobante: e.tipoComprobante ?? "FACTURA_A", numero_comprobante: "0002-00000345", estado: "APROBADO", imputa_cta_cte: true, cta_cte_aplicada_at: null };
      return { data: [...(e.comprobantesProveedor ?? []), propio], error: null };
    }
    if (t === "comprobantes_compra" && op === "select" && l.cols?.includes("numero_comprobante")) return { data: e.previos ?? [], error: null };
    if (t === "comprobantes_compra" && op === "update") {
      return e.conciliacionError ? { data: null, error: { code: e.conciliacionError, message: "Could not find the 'conciliacion' column" } } : { data: null, error: null };
    }
    if (t === "alias_producto_proveedor") return { data: [{ descripcion_original: "Piedras sanitarias", id_producto: 22 }], error: null };
    if (t === "comprobantes_compra" && op === "insert") return { data: { id_comprobante: 999, imputa_cta_cte: true, imputa_stock: true }, error: null };
    if (t === "comprobantes_compra" && op === "select") return { data: { imputa_cta_cte: true, imputa_stock: true }, error: null };
    if (t === "items_compra" && op === "select") return { data: [{ id_item: 1, id_producto: 11, cantidad: 2, factor_unidad: 1 }, { id_item: 2, id_producto: 22, cantidad: 4, factor_unidad: 1 }], error: null };
    if (t === "movimientos_stock") return { data: e.movimientoExistente ? [{ id_movimiento: 5 }] : [], error: null };
    if (t === "ingresos_sin_confirmar") return { data: [], error: null };
    return { data: null, error: null };
  };
}

const rpcs = (log: Llamada[]) => log.filter((l) => l.tipo === "rpc").map((l) => l.nombre);
const escrituras = (log: Llamada[]) => log.filter((l) => l.op && l.op !== "select");
const resultados: [string, string][] = [];
async function caso(nombre: string, fn: () => Promise<void>) {
  try { await fn(); resultados.push(["OK", nombre]); } catch (e) { resultados.push(["FALLA", `${nombre}: ${(e as Error).message}`]); }
}

await caso("normalizarNumero rellena ceros", async () => {
  assert.equal(normalizarNumero("2-345"), "0002-00000345");
  assert.equal(normalizarNumero("0002-00000345"), "0002-00000345");
});

await caso("camino completo con aprobar=true", async () => {
  const { sb, log } = clienteFalso(responderPara({}));
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.pasos));
  assert.equal(r.id_comprobante, 999);
  assert.deepEqual(rpcs(log), ["es_admin", "resolver_comprobante", "aplicar_cta_cte", "aplicar_cta_cte", "ingresar_mercaderia", "ingresar_mercaderia", "aplicar_costos_comprobantes"]);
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
  const r = await procesarComprobante(sb, structuredClone(base), { aprobar: true });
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
  assert.equal(columnas.size, 35, "se esperaban las 35 tablas del esquema");
  assert.throws(() => validarContraEsquema([{ tipo: "from", nombre: "items_compra", op: "insert", datos: { importe: 1 }, filtros: [] }]));
  assert.throws(() => validarContraEsquema([{ tipo: "rpc", nombre: "ingresar_mercaderia", filtros: [], args: { p_producto: 1 } }]));
  assert.throws(() => validarContraEsquema([{ tipo: "rpc", nombre: "resolver_comprobante", filtros: [], args: { p_id: 1, p_accion: "APROBAR" } }]));
});

if (pendientesMigracion.size) console.log(`AVISO columnas validadas contra migraciones no reflejadas en schema.sql: ${[...pendientesMigracion].join(", ")}\n`);
for (const [s, n] of resultados) console.log(`${s.padEnd(5)} ${n}`);
const fallas = resultados.filter((r) => r[0] !== "OK").length;
console.log(`\n${resultados.length - fallas}/${resultados.length} casos OK`);
process.exit(fallas ? 1 : 0);
