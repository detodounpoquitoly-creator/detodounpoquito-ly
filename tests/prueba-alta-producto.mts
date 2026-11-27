// Alta de producto (/api/stock/nuevo): guarda Sección y Proveedor, y tolera que falte la columna id_proveedor.
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar, clienteFalso, validarContraEsquema, type Llamada } from "./apoyo.mts";

const STUBS: Record<string, string> = { "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts` };
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const ruta: typeof import("../app/api/stock/nuevo/route") = await import(pathToFileURL(`${REPO}/app/api/stock/nuevo/route.ts`).href);

type G = typeof globalThis & { sesionPrueba?: unknown };
const producto = (extra: Record<string, unknown> = {}) => ({
  producto: { codigo_interno: "ABCD1234", nombre: "Prueba", categoria: "ARTÍCULOS", tiene_iva: true, iva_pct: 21, costo_base: 1000, ...extra },
  precios: { costo_unitario: 1210, precio_publico: 1700, precio_reventa: 1600 },
});
const post = (body: unknown) => new NextRequest("http://localhost/api/stock/nuevo", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

async function correr(body: unknown, faltaColumna = false) {
  let intentos = 0;
  const { sb, log } = clienteFalso((l: Llamada) => {
    if (l.nombre === "productos" && l.op === "insert") {
      intentos++;
      const fila = l.datos as Record<string, unknown>;
      if (faltaColumna && "id_proveedor" in fila) return { data: null, error: { code: "PGRST204", message: "Could not find the 'id_proveedor' column of 'productos' in the schema cache" } };
      return { data: { id_producto: 99 }, error: null };
    }
    return { data: null, error: null };
  });
  (globalThis as G).sesionPrueba = { user: { email: "a@x.com" }, rol: "administrador", sb, permisos: [] };
  try {
    const res = await ruta.POST(post(body));
    const inserts = log.filter((l) => l.nombre === "productos" && l.op === "insert").map((l) => l.datos as Record<string, unknown>);
    return { res, inserts, intentos, log };
  } finally { delete (globalThis as G).sesionPrueba; }
}

await caso("alta: guarda sección y proveedor", async () => {
  const { res, inserts, log } = await correr(producto({ seccion: " Alimentos ", id_proveedor: 7 }));
  assert.equal(res.status, 200);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].seccion, "Alimentos");
  assert.equal(inserts[0].id_proveedor, 7);
  validarContraEsquema(log);
});
await caso("alta: sin proveedor ni sección no manda esas columnas", async () => {
  const { res, inserts } = await correr(producto({ seccion: "", id_proveedor: null }));
  assert.equal(res.status, 200);
  assert.ok(!("id_proveedor" in inserts[0]));
  assert.ok(!("seccion" in inserts[0]));
});
await caso("alta: sin la migración de id_proveedor reintenta y guarda igual", async () => {
  const { res, inserts, intentos } = await correr(producto({ seccion: "Alimentos", id_proveedor: 7 }), true);
  assert.equal(res.status, 200);
  assert.equal(intentos, 2);
  assert.ok(!("id_proveedor" in inserts[1]));
  assert.equal(inserts[1].seccion, "Alimentos");
});

informar();
