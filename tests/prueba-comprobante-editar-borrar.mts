// Editar y borrar comprobantes: regla del descuento y rutas /editar, /aprobar y /borrar-previa.
// Sin base ni red: sesión y cliente de Supabase sustituidos por stubs. No ejecuta la migración SQL.
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar, clienteFalso, validarContraEsquema, type Responder, type Llamada } from "./apoyo.mts";
import { descuentoGeneral, descuentoRenglones, leerImporte, totalCuadre } from "../lib/comprobante-cuadre.ts";

const STUBS: Record<string, string> = {
  "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts`,
  "@/lib/supabase/admin": `${REPO}/tests/stubs/supabase-admin-rpc.mts`,
};
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const importar = (r: string) => import(pathToFileURL(`${REPO}/app/api/admin/comprobantes/[id]/${r}/route.ts`).href);
const editar: typeof import("../app/api/admin/comprobantes/[id]/editar/route") = await importar("editar");
const confirmar: typeof import("../app/api/admin/comprobantes/[id]/aprobar/route") = await importar("aprobar");
const previa: typeof import("../app/api/admin/comprobantes/[id]/borrar-previa/route") = await importar("borrar-previa");

type G = typeof globalThis & { sesionPrueba?: unknown; adminPrueba?: unknown };
const params = { params: Promise.resolve({ id: "7" }) };
const pedido = (body: unknown) => new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const ok = (data: unknown = null) => ({ data, error: null });
const falla = (code: string, message = code) => ({ data: null, error: { code, message } });

function sesion(responder: Responder, rol = "administrador") {
  const { sb, log } = clienteFalso(responder);
  (globalThis as G).sesionPrueba = { user: { email: "ly@x.com" }, rol, sb, nombre: "Ly" };
  (globalThis as G).adminPrueba = sb;
  return log;
}

const comprobante = {
  id_comprobante: 7, id_proveedor: 2, tipo_comprobante: "FACTURA_A", numero_comprobante: "0001-5", fecha_comprobante: "2026-11-01",
  subtotal: 100, total_iva: 21, perc_iibb: 0, perc_iva: 0, retenciones: 0, total_comprobante: 121, nota_revision: null,
  estado: "APROBADO", cta_cte_aplicada_at: "2026-11-02", descuento: null,
};
const conComprobante = (comp: Record<string, unknown>, otros?: (l: Llamada) => ReturnType<Responder> | undefined): Responder => (l) =>
  otros?.(l) ?? (l.nombre === "comprobantes_compra" && l.op === "select" ? ok(comp) : ok([]));
const renglon = { id_item: 1, cantidad: 2, precio_unitario: 50, descuento_pct: 10, importe_total: 88 };

// --- Regla del descuento ---
await caso("descuento: vacío no resta nada", () => {
  assert.equal(descuentoGeneral(null, 10), 0);
  assert.equal(totalCuadre({ subtotal: 100, descuentoGeneral: 0, iva: 21, percepciones: 0 }), 121);
});
await caso("descuento: lo que ya está en los renglones no se resta dos veces", () => {
  const enRenglones = descuentoRenglones([renglon]);
  assert.equal(enRenglones, 10);
  assert.equal(descuentoGeneral(10, enRenglones), 0);
  assert.equal(descuentoGeneral(25, enRenglones), 15);
  assert.equal(descuentoGeneral(3, enRenglones), 0);
});
await caso("descuento: sin descuento en renglones se resta entero", () => assert.equal(descuentoGeneral(20, 0), 20));
await caso("importes escritos: coma decimal, miles y texto inválido", () => {
  assert.equal(leerImporte("1.234,50"), 1234.5);
  assert.equal(leerImporte("1234.5"), 1234.5);
  assert.ok(Number.isNaN(leerImporte("12a")));
});

// --- editar ---
await caso("editar aprobado: va por la función atómica y no escribe tablas sueltas", async () => {
  const log = sesion(conComprobante(comprobante, (l) => (l.tipo === "rpc" ? ok({ deuda: [{ cambio: 9 }], stock: [] }) : undefined)));
  const res = await editar.POST(pedido({ total_comprobante: 130, descuento: 15, items: [renglon] }), params);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).deuda, [{ cambio: 9 }]);
  const rpc = log.find((l) => l.nombre === "editar_comprobante_aprobado")!;
  assert.deepEqual(rpc.args!.p_cab, { total_comprobante: 130, descuento: 15 });
  assert.equal((rpc.args!.p_items as { importe_total: number }[])[0].importe_total, 88);
  assert.ok(!log.some((l) => l.op === "update" || l.op === "insert"));
});
await caso("editar aprobado sin migración: 409 y no guarda nada", async () => {
  const log = sesion(conComprobante(comprobante, (l) => (l.tipo === "rpc" ? falla("PGRST202") : undefined)));
  const res = await editar.POST(pedido({ nota_revision: "x" }), params);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /20261126_comprobante_editar_borrar/);
  assert.ok(!log.some((l) => l.op === "update"));
});
await caso("editar aprobado: el bloqueo de la base llega como 422 con su mensaje", async () => {
  sesion(conComprobante(comprobante, (l) => (l.tipo === "rpc" ? falla("P0001", "Renglón bloqueado.") : undefined)));
  const res = await editar.POST(pedido({ items: [renglon] }), params);
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error, "Renglón bloqueado. No se guardó nada.");
});
await caso("editar: cuenta corriente aplicada usa la función aunque no esté aprobado", async () => {
  const log = sesion(conComprobante({ ...comprobante, estado: "REVISAR" }, (l) => (l.tipo === "rpc" ? ok({}) : undefined)));
  assert.equal((await editar.POST(pedido({ total_comprobante: 1 }), params)).status, 200);
  assert.ok(log.some((l) => l.nombre === "editar_comprobante_aprobado"));
});
const borrador = { ...comprobante, estado: "CARGADO", cta_cte_aplicada_at: null };
await caso("editar borrador: guarda descuento e importe tal cual se mandan", async () => {
  const log = sesion(conComprobante(borrador));
  const res = await editar.POST(pedido({ descuento: 15, items: [{ ...renglon, id_producto: 4, descripcion_original: "Maíz" }] }), params);
  assert.equal(res.status, 200);
  assert.equal((log.find((l) => l.nombre === "comprobantes_compra" && l.op === "update")!.datos as { descuento: number }).descuento, 15);
  const it = log.find((l) => l.nombre === "items_compra" && l.op === "update")!.datos as Record<string, unknown>;
  assert.equal(it.importe_total, 88);
  // Vinculación manual unificada (lib/vincular-renglon.ts), no una coincidencia automática.
  assert.equal(it.estado_coincidencia, "MANUAL");
  // Sin validarContraEsquema: schema.sql todavía no tiene perc_iibb, perc_iva ni fecha_modificacion.
});
await caso("editar sin la columna descuento: reintenta y avisa", async () => {
  const log = sesion(conComprobante(borrador, (l) =>
    l.op === "update" && "descuento" in (l.datos as object) ? falla("PGRST204") : undefined));
  const res = await editar.POST(pedido({ descuento: 15 }), params);
  assert.equal(res.status, 207);
  assert.match((await res.json()).errores[0], /descuento no se guardó/);
  assert.equal(log.filter((l) => l.nombre === "comprobantes_compra" && l.op === "update").length, 2);
});
await caso("editar: descuento negativo responde 400", async () => {
  sesion(conComprobante(borrador));
  assert.equal((await editar.POST(pedido({ descuento: -1 }), params)).status, 400);
});

// --- aprobar: los efectos salen de la regla del proveedor + tipo ---
const regla = (cta: string, stock: string, costo = "sin_accion") => ({ accion_cta_cte: cta, accion_stock: stock, accion_costo: costo });
const conRegla = (r: Record<string, string> | null) => (l: Llamada) => (l.nombre === "regla_impacto_proveedor" ? ok(r) : undefined);
const RESULTADO = { estado: "APROBADO", regla: true, accion_cta_cte: "sin_accion", accion_stock: "suma", accion_costo: "sin_accion", cta_cte: null, stock_aplicados: 1, costos_aplicados: 0, bajas: [] };

// --- aprobar: el cuadre usa el descuento general ---
await caso("aprobar: descuento ya incluido en renglones y total mal no cuadra", async () => {
  const log = sesion(conComprobante({ ...borrador, descuento: 25, total_comprobante: 121 }, (l) => conRegla(regla("suma", "sin_accion"))(l) ?? (l.nombre === "items_compra" ? ok([renglon]) : undefined)));
  const res = await confirmar.POST(pedido({}), params);
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /No cuadra/);
  assert.ok(!log.some((l) => l.tipo === "rpc"));
});
await caso("aprobar: resta sólo el descuento general y aprueba con aprobar_comprobante", async () => {
  const log = sesion(conComprobante({ ...borrador, descuento: 25, total_comprobante: 106 },
    (l) => conRegla(regla("suma", "sin_accion"))(l) ?? (l.nombre === "items_compra" && l.cols?.includes("descuento_pct") ? ok([renglon]) : undefined)));
  await confirmar.POST(pedido({}), params);
  assert.deepEqual(log.find((l) => l.nombre === "aprobar_comprobante")!.args, { p_id: 7, p_aprobar: true, p_nota: null });
  validarContraEsquema(log.filter((l) => l.tipo === "rpc"));
});

// --- aprobar: comprobantes que sólo mueven stock (sin precios) ---
// Como el 740: sin total, sin cuenta corriente, con renglones vinculados.
const soloStock = {
  ...comprobante, tipo_comprobante: "COMPROBANTE_X", numero_comprobante: "1159493", estado: "BORRADOR", cta_cte_aplicada_at: null,
  subtotal: 0, total_iva: 0, total_comprobante: 0, imputa_cta_cte: false, imputa_stock: true, imputa_costo: false,
};
const sinPrecio = { id_item: 1, id_producto: 4, cantidad: 10, precio_unitario: 0, importe_total: 0, factor_unidad: 1, estado_coincidencia: "COINCIDE" };
// Responde como la base: la consulta de "sin vincular" (filtro is) sale vacía; la regla, la que se pase.
function baseConfirmar(comp: Record<string, unknown>, items: Record<string, unknown>[], r: Record<string, string> | null = regla("sin_accion", "suma"), extra?: (l: Llamada) => ReturnType<Responder> | undefined) {
  return sesion((l) => {
    const e = extra?.(l) ?? conRegla(r)(l);
    if (e) return e;
    if (l.nombre === "aprobar_comprobante") return ok(RESULTADO);
    if (l.nombre === "comprobantes_compra" && l.op === "select") return ok(comp);
    if (l.nombre === "items_compra") return ok(l.filtros.some((f) => f[0] === "is") ? [] : items);
    return ok([]);
  });
}
const nombres = (log: Llamada[]) => log.map((l) => l.nombre);

await caso("solo stock: paso 1 sin total confirma y no aplica nada", async () => {
  const log = baseConfirmar(soloStock, [sinPrecio]);
  assert.equal((await confirmar.POST(pedido({ paso: 1 }), params)).status, 200);
  assert.ok(!log.some((l) => l.tipo === "rpc"));
});
await caso("aprobar SÍ: una sola llamada a aprobar_comprobante; cuenta, stock y costo no se aplican desde la web", async () => {
  const log = baseConfirmar({ ...soloStock, estado: "CARGADO", subtotal: 50 }, [sinPrecio]);
  const res = await confirmar.POST(pedido({ aprobar: true }), params);
  assert.equal(res.status, 200);
  assert.deepEqual(log.filter((l) => l.tipo === "rpc").map((l) => l.nombre), ["aprobar_comprobante"]);
  assert.ok(!nombres(log).some((n) => ["ingresar_mercaderia", "aplicar_cta_cte", "aplicar_costos_comprobantes", "resolver_comprobante", "corregir_impacto_comprobante", "movimientos_cuenta_proveedor", "movimientos_stock"].includes(n)));
  assert.ok(((await res.json()).pasos as { detalle: string }[]).some((p) => /Stock \(suma\)/.test(p.detalle)));
});
await caso("aprobar NO: aprobar_comprobante con p_aprobar false, sin controles ni efectos", async () => {
  const log = baseConfirmar({ ...soloStock, estado: "CARGADO", numero_comprobante: "BORRADOR-1" }, [sinPrecio]);
  const res = await confirmar.POST(pedido({ aprobar: false, nota: "dudoso" }), params);
  assert.equal(res.status, 200);
  assert.deepEqual(log.filter((l) => l.tipo === "rpc").map((l) => l.args), [{ p_id: 7, p_aprobar: false, p_nota: "dudoso" }]);
  assert.ok(!log.some((l) => l.op === "insert" || l.op === "update"));
});
await caso("aprobar sin la migración: 409 con la ruta de la migración y nada aplicado", async () => {
  baseConfirmar({ ...soloStock, estado: "CARGADO" }, [sinPrecio], regla("sin_accion", "suma"), (l) => (l.nombre === "aprobar_comprobante" ? falla("PGRST202") : undefined));
  const res = await confirmar.POST(pedido({}), params);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /20261208_efectos_editables\.sql/);
});
await caso("aprobar: el rechazo de la base (P0001) llega como 422", async () => {
  baseConfirmar({ ...soloStock, estado: "CARGADO" }, [sinPrecio], regla("sin_accion", "suma"), (l) => (l.nombre === "aprobar_comprobante" ? falla("P0001", "El comprobante todavía tiene ítems sin vincular") : undefined));
  const res = await confirmar.POST(pedido({}), params);
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /sin vincular/);
});
await caso("aprobado: 409 y no llama a la base", async () => {
  const log = baseConfirmar({ ...soloStock, estado: "APROBADO" }, [sinPrecio]);
  assert.equal((await confirmar.POST(pedido({}), params)).status, 409);
  assert.ok(!log.some((l) => l.tipo === "rpc"));
});
await caso("solo stock: sin renglones o con renglones sin producto no avanza", async () => {
  for (const items of [[], [sinPrecio, { ...sinPrecio, id_item: 2, id_producto: null, estado_coincidencia: "CREAR_NUEVO" }]]) {
    const log = baseConfirmar({ ...soloStock, estado: "CARGADO" }, items);
    const res = await confirmar.POST(pedido({}), params);
    assert.equal(res.status, 422);
    assert.match((await res.json()).error, /vinculados a un producto/);
    assert.ok(!log.some((l) => l.tipo === "rpc"));
  }
});
await caso("solo stock: igual exige el número", async () => {
  baseConfirmar({ ...soloStock, numero_comprobante: "BORRADOR-1" }, [sinPrecio]);
  assert.equal((await confirmar.POST(pedido({ paso: 1 }), params)).status, 422);
});
await caso("regla con cuenta corriente y total 0 no avanza en ningún paso (no hay movimientos en 0)", async () => {
  for (const [estado, paso] of [["BORRADOR", 1], ["CARGADO", 1], ["CARGADO", undefined]] as const) {
    const log = baseConfirmar({ ...soloStock, estado }, [sinPrecio], regla("suma", "suma"));
    const res = await confirmar.POST(pedido({ paso }), params);
    assert.equal(res.status, 422);
    assert.match((await res.json()).error, /total/i);
    assert.ok(!log.some((l) => l.tipo === "rpc" || l.op === "insert" || l.op === "update"));
  }
});

// --- aprobar: vista previa de costos ---
const conPrecios = { ...soloStock, estado: "CARGADO", tipo_comprobante: "FACTURA_X", imputa_stock: false };
const fila = (id_item: number, id_producto: number, precio: number, importe = precio) =>
  ({ id_item, id_producto, cantidad: 1, precio_unitario: precio, importe_total: importe, factor_unidad: 1, estado_coincidencia: "COINCIDE" });
const renglonesPrecio = [fila(1, 1, 150), fila(2, 2, 50), fila(3, 3, 100), fila(4, 4, 80), fila(5, 5, 0), fila(6, 6, 0, 90), fila(7, 7, 90, 0)];
const conBase = (l: Llamada) => (l.nombre === "productos" ? ok([1, 2, 3].map((id) => ({ id_producto: id, costo_base: 100 }))) : undefined);

await caso("previa de costos: cuenta suben, bajan, sin cambio y nuevos; los 0 no cuentan y no aplica nada", async () => {
  const log = baseConfirmar(conPrecios, renglonesPrecio, regla("sin_accion", "sin_accion", "suma"), conBase);
  const res = await confirmar.POST(pedido({ previa_costos: true }), params);
  assert.deepEqual((await res.json()).previa, { sube: 1, baja: 1, igual: 1, nuevo: 1, total: 4, aplica: true });
  assert.ok(!log.some((l) => l.tipo === "rpc" || l.op === "insert" || l.op === "update"));
  validarContraEsquema(log.filter((l) => l.nombre === "productos"));
});
await caso("previa de costos: sin costo en la regla, aplica = false", async () => {
  baseConfirmar(conPrecios, renglonesPrecio, null, conBase);
  assert.equal((await (await confirmar.POST(pedido({ previa_costos: true }), params)).json()).previa.aplica, false);
});
await caso("previa de costos: una nota no actualiza costos", async () => {
  baseConfirmar({ ...conPrecios, tipo_comprobante: "NOTA_CREDITO_X" }, renglonesPrecio, regla("sin_accion", "sin_accion", "suma"), conBase);
  assert.equal((await (await confirmar.POST(pedido({ previa_costos: true }), params)).json()).previa.total, 0);
});
await caso("si no se puede leer la regla, no se aplica nada", async () => {
  const log = baseConfirmar(conPrecios, renglonesPrecio, null, (l) => (l.nombre === "regla_impacto_proveedor" ? falla("57014") : undefined));
  assert.equal((await confirmar.POST(pedido({}), params)).status, 500);
  assert.ok(!log.some((l) => l.tipo === "rpc"));
});

// --- borrar-previa ---
await caso("borrar-previa: sólo administrador", async () => {
  const log = sesion(() => ok(), "vendedor");
  assert.equal((await previa.GET(pedido({}), params)).status, 403);
  assert.equal(log.length, 0);
});
await caso("borrar-previa: sin migración responde disponible false", async () => {
  sesion(() => falla("PGRST202"));
  assert.deepEqual(await (await previa.GET(pedido({}), params)).json(), { disponible: false });
});
await caso("borrar-previa: devuelve el detalle y llama a la función correcta", async () => {
  const log = sesion(() => ok({ deuda_cambio: -121 }));
  assert.deepEqual(await (await previa.GET(pedido({}), params)).json(), { disponible: true, previa: { deuda_cambio: -121 } });
  validarContraEsquema(log);
});

delete (globalThis as G).sesionPrueba;
delete (globalThis as G).adminPrueba;
informar();
