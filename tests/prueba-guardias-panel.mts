// Guardias de URL del panel (drive, comprobantes-recibidos, gestor-precios) y cron de vencimiento.
// Sin base ni red: la sesión se sustituye por stubs. Cada caso simula administrador, vendedor y sin sesión.
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import { readFileSync } from "node:fs";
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
    if (spec === "next/navigation") return next("next/navigation.js", ctx, next);
    return next(spec, ctx, next);
  },
});

type G = typeof globalThis & { sesionPrueba?: unknown };
const ses = (rol: string | null, permisos: string[] = []) => rol ? { user: { email: "x@x.com" }, rol, permisos, sb: null, nombre: "X" } : { user: null, rol: null, permisos: [], sb: null, nombre: null };
const { guardia } = await import(pathToFileURL(`${REPO}/lib/permisos.ts`).href) as { guardia: (...ks: string[]) => Promise<void> };

// Devuelve a dónde redirige ("" si deja pasar).
async function destino(ks: string[], sesion: unknown): Promise<string> {
  (globalThis as G).sesionPrueba = sesion;
  try { await guardia(...ks); return ""; }
  catch (e) { const d = String((e as { digest?: string }).digest ?? ""); const m = d.match(/NEXT_REDIRECT;[a-z]+;([^;]+)/); if (m) return m[1]; throw e; }
  finally { delete (globalThis as G).sesionPrueba; }
}
// Los layouts son .tsx (Node no los carga): se comprueba en el código qué permiso piden.
const pide = (layout: string) => readFileSync(`${REPO}/${layout}`, "utf8").match(/guardia\(([^)]*)\)/)?.[1].replace(/["\s]/g, "").split(",") ?? [];
const soloAdmin = (layout: string) => /rol !== "administrador"/.test(readFileSync(`${REPO}/${layout}`, "utf8"));

const DRIVE = pide("app/panel/drive/layout.tsx");
const COMP = pide("app/panel/comprobantes-recibidos/layout.tsx");
await caso("layouts piden lo acordado (drive→drive, comprobantes-recibidos→compras, gestor-precios→solo admin)", async () => {
  assert.deepEqual(DRIVE, ["drive"]); assert.deepEqual(COMP, ["compras"]); assert.ok(soloAdmin("app/panel/gestor-precios/layout.tsx"));
});
await caso("drive: administrador entra", async () => assert.equal(await destino(DRIVE, ses("administrador")), ""));
await caso("drive: vendedor con permiso drive entra", async () => assert.equal(await destino(DRIVE, ses("vendedor", ["drive"])), ""));
await caso("drive: vendedor sin permiso drive vuelve a /panel", async () => assert.equal(await destino(DRIVE, ses("vendedor", ["ventas", "compras"])), "/panel"));
await caso("drive: sin sesión va a /login", async () => assert.equal(await destino(DRIVE, ses(null)), "/login"));
await caso("comprobantes-recibidos: vendedor con permiso compras entra", async () => assert.equal(await destino(COMP, ses("vendedor", ["compras"])), ""));
await caso("comprobantes-recibidos: vendedor sin compras vuelve a /panel", async () => assert.equal(await destino(COMP, ses("vendedor", ["drive"])), "/panel"));
await caso("comprobantes-recibidos: administrador entra", async () => assert.equal(await destino(COMP, ses("administrador")), ""));

// Cron de vencimiento: sin el secreto no ejecuta nada.
const { NextRequest } = await import("next/server.js");
const cron: typeof import("../app/api/pedidos/expirar/route") = await import(pathToFileURL(`${REPO}/app/api/pedidos/expirar/route.ts`).href);
const pedir = (auth?: string) => new NextRequest("http://localhost/api/pedidos/expirar", { headers: auth ? { authorization: auth } : {} });
await caso("cron expirar: sin CRON_SECRET configurado responde 401", async () => { delete process.env.CRON_SECRET; assert.equal((await cron.GET(pedir("Bearer x"))).status, 401); });
await caso("cron expirar: sin cabecera responde 401", async () => { process.env.CRON_SECRET = "s"; assert.equal((await cron.GET(pedir())).status, 401); });
await caso("cron expirar: secreto incorrecto responde 401", async () => { process.env.CRON_SECRET = "s"; assert.equal((await cron.GET(pedir("Bearer otro"))).status, 401); });

informar();
