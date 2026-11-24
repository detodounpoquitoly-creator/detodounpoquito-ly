// Total Y de las altas nuevas (precios.costo_unitario, criterio b): costo base − descuento + IVA + percepciones.
// Función pura, sin base de datos: no escribe en producción.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const { totalYAlta, calcular } = await import(pathToFileURL(`${REPO}/lib/calculos-costos.ts`).href);

let ok = 0, fallos = 0;
function caso(nombre: string, f: () => void) {
  try { f(); ok++; console.log("OK   ", nombre); } catch (e) { fallos++; console.log("FALLO", nombre, (e as Error).message); }
}

caso("sin descuento (0 o vacío) no inventa descuento: 1000 + IVA 21% = 1210", () => {
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: 0, iva_pct: 21 }), 1210);
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: "", iva_pct: 21 }), 1210);
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 21 }), 1210);
});
caso("con descuento 10% e IVA 21%: 1000 − 100 + 210 = 1110", () => {
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: 10, iva_pct: 21 }), 1110);
});
caso("IVA 10,5 y 27 usan su alícuota", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 10.5 }), 1105);
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 27 }), 1270);
});
caso("IVA No (iva_pct 0) no suma IVA", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 0, tiene_iva: false }), 1000);
});
caso("percepciones suman sobre el costo base: 1000 + 21% + 3% + 1% = 1250", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 21, percepcion_pct: 3, retencion_pct: 1 }), 1250);
});
caso("misma fórmula que calcular() (importar-lista)", () => {
  const y = calcular({ X: 837.5, descPct: 7, ivaPct: 21, piibbPct: 2, pivaPct: 1 }).total;
  assert.equal(totalYAlta({ costo_base: 837.5, descuento_pct: 7, iva_pct: 21, percepcion_pct: 2, retencion_pct: 1 }), y);
});
caso("sin costo base devuelve el valor informado (no calcula)", () => {
  assert.equal(totalYAlta({ costo_base: null, iva_pct: 21 }, 500), 500);
  assert.equal(totalYAlta({ costo_base: 0, iva_pct: 21 }), 0);
});

console.log(fallos === 0 ? `${ok}/${ok} casos OK` : `${fallos} caso(s) fallaron`);
process.exit(fallos === 0 ? 0 : 1);
