// Editar y borrar comprobantes: regla del descuento y rutas /editar, /confirmar y /borrar-previa.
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
const confirmar: typeof import("../app/api/admin/comprobantes/[id]/confirmar/route") = await importar("confirmar");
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
  assert.equal(it.estado_coincidencia, "COINCIDENCIA");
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

// --- confirmar: el cuadre usa el descuento general ---
await caso("confirmar: descuento ya incluido en renglones y total mal no cuadra", async () => {
  sesion(conComprobante({ ...borrador, descuento: 25, total_comprobante: 121 }, (l) => (l.nombre === "items_compra" ? ok([renglon]) : undefined)));
  assert.equal((await confirmar.POST(pedido({}), params)).status, 422);
});
await caso("confirmar: resta sólo el descuento general y aprueba", async () => {
  const log = sesion(conComprobante({ ...borrador, descuento: 25, total_comprobante: 106, imputa_cta_cte: false, imputa_stock: false },
    (l) => (l.nombre === "items_compra" && l.cols?.includes("descuento_pct") ? ok([renglon]) : undefined)));
  await confirmar.POST(pedido({}), params);
  assert.ok(log.some((l) => l.nombre === "resolver_comprobante"));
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
