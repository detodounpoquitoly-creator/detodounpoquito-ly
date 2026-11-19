// Webhook de Mercado Pago: firma, monto, estados e idempotencia. Sin base ni red (stubs).
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { REPO, caso, informar } from "./apoyo.mts";

type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@/lib/supabase/admin") return next(pathToFileURL(`${REPO}/tests/stubs/supabase-admin-mp.mts`).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const ruta: typeof import("../app/api/mp/webhook/route") = await import(pathToFileURL(`${REPO}/app/api/mp/webhook/route.ts`).href);

type Estado = { venta: { id_venta: number; total: number; estado: string } | null; tx: Map<string, unknown>; rpc: unknown[]; rpcResp: { data: unknown; error: { code?: string } | null } };
type G = typeof globalThis & { dbMp?: Estado };
const g = globalThis as G;
const fetchOriginal = globalThis.fetch;
const SECRETO = "secreto-de-prueba";
let llamadasMp = 0;

function nuevoEstado(estado = "PENDIENTE", total = 1000): Estado {
  return { venta: { id_venta: 7, total, estado }, tx: new Map(), rpc: [], rpcResp: { data: "OK", error: null } };
}
function mp(pago: Record<string, unknown>) {
  llamadasMp = 0;
  globalThis.fetch = (async () => { llamadasMp++; return new Response(JSON.stringify(pago), { status: 200 }); }) as typeof fetch;
}
function firmar(id: string, ts = "1700000000", reqId = "req-1") {
  const v1 = createHmac("sha256", SECRETO).update(`id:${id};request-id:${reqId};ts:${ts};`).digest("hex");
  return { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": reqId };
}
function post(cuerpo: string, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/mp/webhook", { method: "POST", body: cuerpo, headers: { "content-type": "application/json", ...headers } });
}
const evento = (id = "123", action = "payment.updated") => JSON.stringify({ action, data: { id } });
const aprobado = (extra: Record<string, unknown> = {}) => ({ status: "approved", external_reference: "7", transaction_amount: 1000, currency_id: "ARS", ...extra });

async function con(estado: Estado, secreto: string | undefined, fn: () => Promise<void>, vercelEnv?: string) {
  g.dbMp = estado;
  process.env.MP_ACCESS_TOKEN = "tok";
  if (secreto) process.env.MP_WEBHOOK_SECRET = secreto; else delete process.env.MP_WEBHOOK_SECRET;
  if (vercelEnv) process.env.VERCEL_ENV = vercelEnv; else delete process.env.VERCEL_ENV;
  try { await fn(); } finally { globalThis.fetch = fetchOriginal; delete g.dbMp; }
}

await caso("cuerpo inválido responde 200 sin procesar", () => con(nuevoEstado(), SECRETO, async () => {
  mp(aprobado());
  const res = await ruta.POST(post("{no json"));
  assert.equal(res.status, 200); assert.equal(llamadasMp, 0);
}));

await caso("acción distinta responde 200 sin consultar a MP", () => con(nuevoEstado(), SECRETO, async () => {
  mp(aprobado());
  const res = await ruta.POST(post(JSON.stringify({ action: "payment.deleted", data: { id: "1" } })));
  assert.equal(res.status, 200); assert.equal(llamadasMp, 0);
}));

await caso("firma inválida responde 401 y no consulta a MP", () => con(nuevoEstado(), SECRETO, async () => {
  mp(aprobado());
  const res = await ruta.POST(post(evento(), { "x-signature": "ts=1,v1=abc", "x-request-id": "r" }));
  assert.equal(res.status, 401); assert.equal(llamadasMp, 0);
}));

await caso("sin secreto en producción responde 503", () => con(nuevoEstado(), undefined, async () => {
  mp(aprobado());
  const res = await ruta.POST(post(evento()));
  assert.equal(res.status, 503); assert.equal(llamadasMp, 0);
}, "production"));

await caso("pago aprobado con firma válida confirma la venta PENDIENTE", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado());
  const res = await ruta.POST(post(evento(), firmar("123")));
  assert.equal(res.status, 200);
  assert.deepEqual(e.rpc, [{ p_id_venta: 7, p_mp_payment_id: "123", p_monto: 1000 }]);
  assert.equal(e.tx.size, 1);
}));

await caso("sin secreto fuera de producción procesa igual (consulta a MP)", () => con(nuevoEstado(), undefined, async () => {
  const e = g.dbMp!; mp(aprobado());
  const res = await ruta.POST(post(evento("123", "payment.created")));
  assert.equal(res.status, 200); assert.equal(e.rpc.length, 1);
}));

await caso("monto menor al total no acredita", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado({ transaction_amount: 500 }));
  assert.equal((await ruta.POST(post(evento(), firmar("123")))).status, 200);
  assert.equal(e.rpc.length, 0);
}));

await caso("moneda distinta de ARS no acredita", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado({ currency_id: "USD" }));
  await ruta.POST(post(evento(), firmar("123")));
  assert.equal(e.rpc.length, 0);
}));

await caso("venta ANULADA nunca pasa a PAGADA", () => con(nuevoEstado("ANULADA"), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado());
  assert.equal((await ruta.POST(post(evento(), firmar("123")))).status, 200);
  assert.equal(e.rpc.length, 0);
}));

await caso("pago no aprobado solo registra la transacción", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado({ status: "pending" }));
  await ruta.POST(post(evento(), firmar("123")));
  assert.equal(e.rpc.length, 0); assert.equal(e.tx.size, 1);
}));

await caso("notificación repetida no duplica mp_transacciones", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; mp(aprobado({ status: "pending" }));
  await ruta.POST(post(evento(), firmar("123")));
  await ruta.POST(post(evento(), firmar("123")));
  assert.equal(e.tx.size, 1);
}));

await caso("conflicto único (23505) en la confirmación se trata como éxito", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; e.rpcResp = { data: null, error: { code: "23505" } }; mp(aprobado());
  assert.equal((await ruta.POST(post(evento(), firmar("123")))).status, 200);
}));

await caso("error de base en la confirmación responde 500 (MP reintenta)", () => con(nuevoEstado(), SECRETO, async () => {
  const e = g.dbMp!; e.rpcResp = { data: null, error: { code: "XX000" } }; mp(aprobado());
  assert.equal((await ruta.POST(post(evento(), firmar("123")))).status, 500);
}));

informar();
