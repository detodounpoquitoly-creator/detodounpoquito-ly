// Herramientas del asistente con una base simulada (sin red ni base real).
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const { ejecutarHerramienta, HERRAMIENTAS, herramientasPara } = await import(pathToFileURL(`${REPO}/lib/asistente-tools.ts`).href);

// Constructor encadenable: devuelve siempre las filas de la tabla pedida.
function sb(tablas: Record<string, unknown>) {
  return {
    from(t: string) {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "ilike", "order", "limit"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: Array.isArray(tablas[t]) ? (tablas[t] as unknown[])[0] ?? null : tablas[t], error: null });
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tablas[t] ?? [], error: null }).then(ok);
      return q;
    },
  };
}

assert.equal(HERRAMIENTAS.length, 5);
const ADMIN = { rol: "administrador", permisos: [] };
const VEND = { rol: "vendedor", permisos: [] as string[] };
assert.deepEqual(herramientasPara(VEND).map((h: { function: { name: string } }) => h.function.name), ["buscar_producto", "stock_bajo", "consultar_ayuda"]);
assert.equal(herramientasPara({ rol: "vendedor", permisos: ["ventas"] }).length, 4);
assert.equal((await ejecutarHerramienta(sb({ productos: [{ id_producto: 1, nombre: "A" }] }), "preparar_venta", { producto: "a" }, VEND)).propuesta, undefined);
const { partirAyuda, buscarAyuda } = await import(pathToFileURL(`${REPO}/lib/asistente-ayuda.ts`).href);
const frags = partirAyuda(readFileSync(`${REPO}/content/ayuda.html`, "utf8"));
assert.ok(frags.length >= 60, `tarjetas: ${frags.length}`);
assert.ok(!frags.some((f: { id: string }) => f.id === "datos-no-confirmados"), "excluye datos no confirmados");
assert.ok(buscarAyuda("crear producto", frags).length > 0, "encuentra crear producto");
assert.equal(buscarAyuda("¿Cómo creo un producto?", frags)[0].id, "crear-producto");
assert.equal(buscarAyuda("zzzxxx", frags).length, 0);
const b = await ejecutarHerramienta(sb({ panel_productos: [{ nombre: "Alimento perro", stock_actual: 4, precio_publico: 100, precio_oferta: 90 }] }), "buscar_producto", { texto: "perro" }, ADMIN);
assert.deepEqual(b.resultado, [{ producto: "Alimento perro", stock: 4, precio: 90 }]);
assert.ok((await ejecutarHerramienta(sb({}), "buscar_producto", { texto: "x" }, ADMIN)).resultado);

const s = await ejecutarHerramienta(sb({ proveedores: [{ id_proveedor: 1, razon_social: "Walker" }], cuentas_proveedor: { saldo_deuda: 85 } }), "saldo_proveedor", { nombre: "walk" }, ADMIN);
assert.deepEqual(s.resultado, [{ proveedor: "Walker", deuda: 85 }]);

const v = await ejecutarHerramienta(sb({ productos: [{ id_producto: 7, nombre: "Piedras" }] }), "preparar_venta", { producto: "piedras", cantidad: 2 }, ADMIN);
assert.deepEqual(v.propuesta, { tipo: "venta", id_producto: 7, nombre: "Piedras", cantidad: 2 });
const dup = await ejecutarHerramienta(sb({ productos: [{ id_producto: 1, nombre: "A" }, { id_producto: 2, nombre: "AB" }] }), "preparar_venta", { producto: "a" }, ADMIN);
assert.equal(dup.propuesta, undefined, "ambiguo: no propone");
assert.equal((await ejecutarHerramienta(sb({}), "preparar_venta", { producto: "a", cantidad: -1 }, ADMIN)).propuesta, undefined);
assert.ok("error" in ((await ejecutarHerramienta(sb({}), "otra", {}, ADMIN)).resultado as object));
console.log("asistente-tools: OK");
