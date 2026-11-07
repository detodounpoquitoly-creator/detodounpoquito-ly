// Caminos de error de las rutas admin: procesar de comprobantes y callback OAuth de Drive.
// Sin base ni red: la sesión y el cliente de Supabase se sustituyen por stubs (tests/stubs).
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar } from "./apoyo.mts";

const STUBS: Record<string, string> = {
  "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts`,
  "@/lib/supabase/admin": `${REPO}/tests/stubs/supabase-admin.mts`,
};
// Este hook se registra después de resolver-next, así que corre primero y redirige a los stubs.
// registerHooks existe en Node 24 pero @types/node aún no lo declara: se tipa aquí a mano.
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const procesar: typeof import("../app/api/admin/comprobantes/procesar/route") = await import(pathToFileURL(`${REPO}/app/api/admin/comprobantes/procesar/route.ts`).href);
const callback: typeof import("../app/api/admin/drive/oauth/callback/route") = await import(pathToFileURL(`${REPO}/app/api/admin/drive/oauth/callback/route.ts`).href);

type G = typeof globalThis & { sesionPrueba?: unknown };
const admin = { user: { email: "ly@x.com" }, rol: "administrador", sb: null, nombre: "Ly" };
const cliente = { user: { email: "c@x.com" }, rol: "cliente", sb: null, nombre: null };
const sinSesion = { user: null, rol: null, sb: null, nombre: null };
const VARS = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"];
const fetchOriginal = globalThis.fetch;

function conSesion(sesion: unknown, fn: () => Promise<void>) {
  (globalThis as G).sesionPrueba = sesion;
  return fn().finally(() => { delete (globalThis as G).sesionPrueba; });
}
function postProcesar(cuerpo: string) {
  return new NextRequest("http://localhost/api/admin/comprobantes/procesar", { method: "POST", body: cuerpo, headers: { "content-type": "application/json" } });
}
function getCallback(query: string, cookie?: string) {
  return new NextRequest(`http://localhost/api/admin/drive/oauth/callback${query}`, { headers: cookie ? { cookie } : {} });
}

// --- procesar ---
await caso("procesar: sin sesión responde 401", () => conSesion(sinSesion, async () => {
  const res = await procesar.POST(postProcesar("{}"));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "No autenticado" });
}));

await caso("procesar: rol cliente responde 403", () => conSesion(cliente, async () => {
  const res = await procesar.POST(postProcesar("{}"));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "No autorizado" });
}));

await caso("procesar: cuerpo que no es JSON responde 400", () => conSesion(admin, async () => {
  const res = await procesar.POST(postProcesar("{no json"));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "JSON inválido" });
}));

await caso("procesar: sin comprobante responde 400", () => conSesion(admin, async () => {
  const res = await procesar.POST(postProcesar("{}"));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Falta comprobante con items" });
}));

await caso("procesar: comprobante sin lista de items responde 400", () => conSesion(admin, async () => {
  const res = await procesar.POST(postProcesar(JSON.stringify({ comprobante: { items: "no es lista" } })));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Falta comprobante con items" });
}));

// --- callback OAuth ---
await caso("callback: sin sesión redirige a /login", () => conSesion(sinSesion, async () => {
  const res = await callback.GET(getCallback("?code=x&state=s", "drive_oauth_state=s"));
  assert.ok([307, 308].includes(res.status), `status ${res.status}`);
  assert.match(res.headers.get("location") ?? "", /\/login$/);
}));

await caso("callback: rol cliente responde 403", () => conSesion(cliente, async () => {
  const res = await callback.GET(getCallback("?code=x&state=s", "drive_oauth_state=s"));
  assert.equal(res.status, 403);
}));

await caso("callback: Google devuelve error y muestra cancelación", () => conSesion(admin, async () => {
  const res = await callback.GET(getCallback("?error=access_denied", "drive_oauth_state=s"));
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Autorización cancelada/);
}));

await caso("callback: state distinto de la cookie responde inválida", () => conSesion(admin, async () => {
  const res = await callback.GET(getCallback("?code=x&state=otro", "drive_oauth_state=s"));
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Autorización inválida/);
}));

await caso("callback: sin cookie de state responde inválida", () => conSesion(admin, async () => {
  const res = await callback.GET(getCallback("?code=x&state=s"));
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Autorización inválida/);
}));

await caso("callback: sin credenciales OAuth en el entorno responde 500", async () => {
  for (const v of VARS) delete process.env[v];
  await conSesion(admin, async () => {
    const res = await callback.GET(getCallback("?code=x&state=s", "drive_oauth_state=s"));
    assert.equal(res.status, 500);
    assert.match(await res.text(), /Falta configuración/);
  });
});

await caso("callback: Google responde sin refresh_token", async () => {
  process.env.GOOGLE_OAUTH_CLIENT_ID = "id";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "sec";
  globalThis.fetch = (async () => new Response(JSON.stringify({ access_token: "t" }), { status: 200 })) as typeof fetch;
  try {
    await conSesion(admin, async () => {
      const res = await callback.GET(getCallback("?code=x&state=s", "drive_oauth_state=s"));
      assert.equal(res.status, 400);
      assert.match(await res.text(), /No se obtuvo refresh token/);
    });
  } finally {
    globalThis.fetch = fetchOriginal;
    for (const v of VARS) delete process.env[v];
  }
});

informar();
