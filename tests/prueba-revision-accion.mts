// @ts-nocheck: @types/node instalado no tipa registerHooks (API de Node 24); la prueba corre con Node directo.
// Prueba de app/api/revision/accion/route.ts con stubs de supabase-js y de la sesión (sin base real).
// Verifica el mapeo de validaciones, códigos HTTP y el argumento p_motivo enviado a la RPC.
import { pathToFileURL } from "node:url";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";

type Rpc = { nombre: string; args: Record<string, unknown> };
type Sesion = { user: { id: string; email: string } | null; rol: string | null };
type RpcRespuesta = { data: unknown; error: { code?: string; message: string } | null };

const g = globalThis as unknown as {
  __rpc: Rpc[];
  __sesion: Sesion;
  __respuesta: RpcRespuesta;
  __proveedorExiste: (id: number) => boolean;
};
g.__rpc = [];
g.__proveedorExiste = () => true;
g.__sesion = { user: { id: "u1", email: "admin@test" }, rol: "administrador" };
g.__respuesta = { data: { ok: true }, error: null };

const stubSupabase = `
export function createClient() {
  return {
    rpc: async (nombre, args) => { globalThis.__rpc.push({ nombre, args }); return globalThis.__respuesta; },
    from: () => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({
      data: globalThis.__proveedorExiste(id) ? { id_proveedor: id } : null, error: null }) }) }) }),
  };
}`;
const stubSesion = `
export async function usuarioActual() { return { user: globalThis.__sesion.user, rol: globalThis.__sesion.rol }; }`;
const dataUrl = (src: string) => "data:text/javascript," + encodeURIComponent(src);

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@supabase/supabase-js") return { url: dataUrl(stubSupabase), shortCircuit: true, format: "module" };
    if (spec === "@/lib/supabase/server") return { url: dataUrl(stubSesion), shortCircuit: true, format: "module" };
    if (spec === "next/server") return next("next/server.js", ctx);
    return next(spec, ctx);
  },
});

const { POST } = await import(pathToFileURL(`${process.cwd()}/app/api/revision/accion/route.ts`).href);

const BASE = { id_proveedor: 20, tipo_comprobante: "FACTURA A", accion_cta_cte: "suma", accion_stock: "resta" };
async function llamar(cuerpo: unknown) {
  const res = await POST(new Request("http://x/api/revision/accion", { method: "POST", body: JSON.stringify(cuerpo) }));
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

let fallos = 0;
async function caso(nombre: string, fn: () => Promise<void>) {
  g.__rpc.length = 0;
  g.__sesion = { user: { id: "u1", email: "admin@test" }, rol: "administrador" };
  g.__respuesta = { data: { ok: true }, error: null };
  g.__proveedorExiste = () => true;
  try { await fn(); console.log("OK  ", nombre); }
  catch (e) { fallos++; console.log("FALLO", nombre, "\n     ", (e as Error).message); }
}

await caso("sin sesión -> 401", async () => {
  g.__sesion = { user: null, rol: null };
  assert.equal((await llamar(BASE)).status, 401);
});
await caso("usuario no administrador -> 403", async () => {
  g.__sesion = { user: { id: "u2", email: "v@test" }, rol: "vendedor" };
  assert.equal((await llamar(BASE)).status, 403);
});
await caso("proveedor inválido -> 400", async () => {
  const r = await llamar({ ...BASE, id_proveedor: 0 });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Proveedor inválido");
});
await caso("proveedor inexistente -> 400 'Proveedor inexistente' y no llama a la RPC", async () => {
  g.__proveedorExiste = () => false;
  const r = await llamar(BASE);
  assert.equal(r.status, 400); assert.equal(r.json.error, "Proveedor inexistente"); assert.equal(g.__rpc.length, 0);
});
await caso("falta tipo -> 400", async () => {
  const r = await llamar({ ...BASE, tipo_comprobante: "" });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Falta el tipo de comprobante");
});
await caso("acción inválida -> 400 y no llama a la RPC", async () => {
  const r = await llamar({ ...BASE, accion_stock: "otra" });
  assert.equal(r.status, 400); assert.equal(g.__rpc.length, 0);
});
await caso("motivo de 201 caracteres -> 400 y no llama a la RPC", async () => {
  const r = await llamar({ ...BASE, motivo: "x".repeat(201) });
  assert.equal(r.status, 400); assert.equal(g.__rpc.length, 0);
});
await caso("motivo de 200 caracteres pasa", async () => {
  const r = await llamar({ ...BASE, motivo: "x".repeat(200) });
  assert.equal(r.status, 200); assert.equal(g.__rpc[0].args.p_motivo, "x".repeat(200));
});
await caso("sin motivo -> p_motivo null", async () => {
  await llamar(BASE);
  assert.equal(g.__rpc[0].args.p_motivo, null);
});
await caso("motivo solo espacios -> p_motivo null", async () => {
  await llamar({ ...BASE, motivo: "   " });
  assert.equal(g.__rpc[0].args.p_motivo, null);
});
await caso("motivo con espacios -> se envía recortado", async () => {
  await llamar({ ...BASE, motivo: "  acuerdo con proveedor  " });
  assert.equal(g.__rpc[0].args.p_motivo, "acuerdo con proveedor");
});
await caso("RPC sin función (PGRST202) -> 503", async () => {
  g.__respuesta = { data: null, error: { code: "PGRST202", message: "not found" } };
  const r = await llamar(BASE);
  assert.equal(r.status, 503);
});
await caso("RPC error de negocio (tipo inexistente) -> 400 con mensaje", async () => {
  g.__respuesta = { data: null, error: { message: "Tipo inexistente" } };
  const r = await llamar(BASE);
  assert.equal(r.status, 400); assert.equal(r.json.error, "Tipo inexistente");
});
await caso("RPC ok -> 200 con parámetros esperados", async () => {
  const r = await llamar(BASE);
  assert.equal(r.status, 200);
  assert.deepEqual(g.__rpc[0].args, {
    p_id_proveedor: 20, p_tipo: "FACTURA A", p_accion_cta: "suma", p_accion_stock: "resta",
    p_usuario: "admin@test", p_motivo: null,
  });
});

console.log(fallos === 0 ? "\nTodas las pruebas de revision/accion pasaron." : `\n${fallos} prueba(s) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
