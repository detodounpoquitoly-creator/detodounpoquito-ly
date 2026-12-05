// Modos del panel (Mostrador / Control): lógica pura, sin base de datos ni producción.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const M = await import(pathToFileURL(`${REPO}/lib/modos-panel.ts`).href);
let ok = 0, fallos = 0;
function caso(nombre: string, f: () => void) {
  try { f(); ok++; console.log("OK   ", nombre); } catch (e) { fallos++; console.log("FALLO", nombre, (e as Error).message); }
}

caso("Mostrador: admin y vendedor con productos.stock entran; vendedor sin permiso y cliente no", () => {
  assert.equal(M.puedeMostrador("administrador", []), true);
  assert.equal(M.puedeMostrador("vendedor", ["productos.stock"]), true);
  assert.equal(M.puedeMostrador("vendedor", ["productos.costos"]), false);
  assert.equal(M.puedeMostrador("cliente", ["productos.stock"]), false);
  assert.equal(M.puedeMostrador(null, []), false);
});
caso("Control: solo administrador (vendedor con productos.costos NO)", () => {
  assert.equal(M.puedeControl("administrador"), true);
  assert.equal(M.puedeControl("vendedor"), false);
});
caso("Mostrador: la proyección nunca incluye costos, impuestos, márgenes ni proveedor", () => {
  const fila = { id_producto: 1, codigo_interno: "A1", nombre: "X", seccion: "S", categoria: "C", stock_actual: 3, id_producto_padre: null,
    cantidad_fraccion: null, tipo_fraccion: null, costo_base: 999, costo_unitario: 1210, iva_pct: 21, tiene_iva: true, percepcion_pct: 3,
    retencion_pct: 0, descuento_pct: 10, id_proveedor: 7, margen_publico: 40 };
  const out = M.proyectarMostrador(fila, { precio_publico: "1500", precio_reventa: 1400 });
  for (const prohibido of ["costo_base", "costo_unitario", "iva_pct", "tiene_iva", "percepcion_pct", "retencion_pct", "descuento_pct", "id_proveedor", "margen_publico", "margen_reventa"])
    assert.equal(prohibido in out, false, `filtra ${prohibido}`);
  assert.equal(out.precio_publico, 1500);
  assert.equal(out.precio_reventa, 1400);
  assert.equal(out.stock_actual, 3);
});
caso("Mostrador: producto sin precio cargado devuelve null, no cero inventado", () => {
  const out = M.proyectarMostrador({ id_producto: 2, nombre: "Y", stock_actual: 0 }, null);
  assert.equal(out.precio_publico, null);
  assert.equal(out.precio_reventa, null);
});
caso("Conteo: acepta 0 y decimales hasta 2; rechaza negativos, texto y 3 decimales", () => {
  assert.deepEqual(M.validarConteo(0), { ok: true, valor: 0 });
  assert.deepEqual(M.validarConteo("2,5".replace(",", ".")), { ok: true, valor: 2.5 });
  assert.equal(M.validarConteo(-1).ok, false);
  assert.equal(M.validarConteo("abc").ok, false);
  assert.equal(M.validarConteo(1.234).ok, false);
  assert.equal(M.validarConteo("").ok, false);
});
caso("Costo: 0% = 0 y IVA solo alícuotas válidas (0, 10,5, 21, 27)", () => {
  const v = M.validarCosto({ X: 1000, descPct: 0, ivaPct: 21, piibbPct: 0, pivaPct: 0 });
  assert.equal(v.ok, true);
  assert.equal(v.valor.descPct, 0);
  for (const a of [0, 10.5, 21, 27]) assert.equal(M.validarCosto({ X: 1, descPct: 0, ivaPct: a, piibbPct: 0, pivaPct: 0 }).ok, true);
  assert.equal(M.validarCosto({ X: 1, descPct: 0, ivaPct: 19, piibbPct: 0, pivaPct: 0 }).ok, false);
});
caso("Costo: rechaza costo negativo, porcentajes fuera de 0-100 y campos vacíos", () => {
  assert.equal(M.validarCosto({ X: -5, descPct: 0, ivaPct: 21, piibbPct: 0, pivaPct: 0 }).ok, false);
  assert.equal(M.validarCosto({ X: 1, descPct: 101, ivaPct: 21, piibbPct: 0, pivaPct: 0 }).ok, false);
  assert.equal(M.validarCosto({ X: 1, descPct: "", ivaPct: 21, piibbPct: 0, pivaPct: 0 }).ok, false);
  assert.equal(M.validarCosto({ X: 1, descPct: 0, ivaPct: 21, piibbPct: -1, pivaPct: 0 }).ok, false);
});
caso("Costo: percepción y retención editables (no ocultas)", () => {
  const v = M.validarCosto({ X: 100, descPct: 0, ivaPct: 21, piibbPct: 3, pivaPct: 2 });
  assert.equal(v.valor.piibbPct, 3);
  assert.equal(v.valor.pivaPct, 2);
});

console.log(`\n${ok} OK · ${fallos} FALLO`);
if (fallos) process.exit(1);
