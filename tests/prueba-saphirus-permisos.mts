import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar } from "./apoyo.mts";

const STUBS: Record<string, string> = {
  "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts`,
  "@/lib/supabase/admin": `${REPO}/tests/stubs/supabase-admin.mts`,
};
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const base: typeof import("../app/api/saphirus-stock/route") = await import(pathToFileURL(`${REPO}/app/api/saphirus-stock/route.ts`).href);
const previsualizar: typeof import("../app/api/saphirus-stock/previsualizar/route") = await import(pathToFileURL(`${REPO}/app/api/saphirus-stock/previsualizar/route.ts`).href);
const aprobar: typeof import("../app/api/admin/saphirus-stock/[id]/aprobar/route") = await import(pathToFileURL(`${REPO}/app/api/admin/saphirus-stock/[id]/aprobar/route.ts`).href);
const rechazar: typeof import("../app/api/admin/saphirus-stock/[id]/rechazar/route") = await import(pathToFileURL(`${REPO}/app/api/admin/saphirus-stock/[id]/rechazar/route.ts`).href);

type G = typeof globalThis & { sesionPrueba?: unknown };
const sinSesion = { user: null, rol: null, sb: null, nombre: null };
const cliente = { user: { email: "c@x.com" }, rol: "cliente", sb: null, nombre: "Cliente" };
const vendedor = { user: { email: "v@x.com" }, rol: "vendedor", sb: null, nombre: "Vendedor" };
const admin = { user: { email: "a@x.com" }, rol: "administrador", sb: null, nombre: "Admin" };

function conSesion(sesion: unknown, fn: () => Promise<void>) {
  (globalThis as G).sesionPrueba = sesion;
  return fn().finally(() => { delete (globalThis as G).sesionPrueba; });
}
function post(body = "{}") {
  return new NextRequest("http://localhost/api/saphirus-stock", { method: "POST", body, headers: { "content-type": "application/json" } });
}

await caso("Saphirus: sin sesión responde 401", () => conSesion(sinSesion, async () => {
  assert.equal((await base.POST(post())).status, 401);
}));
await caso("Saphirus: cliente no puede subir", () => conSesion(cliente, async () => {
  assert.equal((await base.POST(post())).status, 403);
}));
await caso("Saphirus: vendedor puede llegar al flujo de subida", () => conSesion(vendedor, async () => {
  const res = await base.POST(post());
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Falta el archivo" });
}));
await caso("Saphirus: vendedor puede previsualizar", () => conSesion(vendedor, async () => {
  const res = await previsualizar.POST(post());
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Falta el archivo" });
}));
await caso("Saphirus: cliente no puede previsualizar", () => conSesion(cliente, async () => {
  assert.equal((await previsualizar.POST(post())).status, 403);
}));
await caso("Saphirus: vendedor no puede aprobar", () => conSesion(vendedor, async () => {
  const res = await aprobar.POST(post(), { params: Promise.resolve({ id: "1" }) });
  assert.equal(res.status, 403);
}));
await caso("Saphirus: vendedor no puede rechazar", () => conSesion(vendedor, async () => {
  const res = await rechazar.POST(post(), { params: Promise.resolve({ id: "1" }) });
  assert.equal(res.status, 403);
}));
await caso("Saphirus: administrador con ID inválido responde 400", () => conSesion(admin, async () => {
  const res = await aprobar.POST(post(), { params: Promise.resolve({ id: "0" }) });
  assert.equal(res.status, 400);
}));

informar();
