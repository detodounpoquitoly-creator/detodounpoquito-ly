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

// Presentaciones fraccionadas (x1/x3/x5) del formulario: su costo sale del Total Y de la bolsa, sin sumar impuestos dos veces.
const { presentacionFraccion, costoFraccion } = await import(pathToFileURL(`${REPO}/lib/reglas-precios.ts`).href);
const margenes = [{ categoria: "ALIMENTOS", presentacion: "x1", margen: 50 }];
caso("fracción: costo = Y de la bolsa / contenido × n (IVA 21%, sin descuento)", () => {
  const Y = totalYAlta({ costo_base: 1000, iva_pct: 21 });
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 21 } });
  assert.equal(r.costo, costoFraccion(Y, 10, 1));
  assert.equal(r.costo, 121);
});
caso("fracción: el precio usa el costo ya con impuestos (121 × 1,5 → 200)", () => {
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 21 } });
  assert.equal(r.precio, 200);
});
caso("fracción: IVA No no suma IVA (100)", () => {
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: false, iva_pct: 0 } });
  assert.equal(r.costo, 100);
});
caso("sugerencia posterior al alta: n=3 con IVA 10,5 = Y de la bolsa / contenido × 3 (sin sumar impuestos dos veces)", () => {
  const Y = totalYAlta({ costo_base: 1000, iva_pct: 10.5 });
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 3, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 10.5 } });
  assert.equal(r.costo, costoFraccion(Y, 10, 3));
  assert.equal(r.costo, 331.5);
});
caso("fracción: sin contenido o sin costo devuelve 0", () => {
  assert.equal(presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 0, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true } }).costo, 0);
});

console.log(fallos === 0 ? `${ok}/${ok} casos OK` : `${fallos} caso(s) fallaron`);
process.exit(fallos === 0 ? 0 : 1);
