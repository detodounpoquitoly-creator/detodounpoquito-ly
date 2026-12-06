// Costo X de un renglón de compra (lib/costo-renglon.ts): costo SIN descuento, sin IVA, sin percepciones.
// Función pura, sin base de datos: no escribe en producción.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const CR = await import(pathToFileURL(`${REPO}/lib/costo-renglon.ts`).href);
const { costoXDeRenglon: X, descuentoDeRenglon: D } = CR;

let ok = 0, fallos = 0;
function caso(nombre: string, f: () => void) {
  try { f(); ok++; console.log("OK   ", nombre); } catch (e) { fallos++; console.log("FALLO", nombre, (e as Error).message); }
}

// Factura La Red 0020-00070630 (comp. 821), Bactrovet Plata x250: el precio impreso ya viene con el 8%.
const laRed = { cantidad: 3, precio_unitario: 5951.05, descuento_pct: 8, importe_total: 17853.14, factor_unidad: 1 };
caso("La Red (precio impreso neto): X = 17.853,14 ÷ 0,92 ÷ 3 = 6.468,53", () => {
  assert.equal(D(laRed), 8);
  assert.equal(X(laRed), 6468.53);
});
caso("La Red contra el costo base de la lista: +0,7%, no −7,4%", () => {
  const dif = (X(laRed) / 6425 - 1) * 100;
  assert.ok(dif > 0.6 && dif < 0.8, `dif ${dif}`);
});

// Nestlé imprime el precio bruto y el importe ya viene descontado.
const nestle = { cantidad: 2, precio_unitario: 100, descuento_pct: 25, importe_total: 150, factor_unidad: 1 };
caso("Precio bruto (importe ya descontado): X = 150 ÷ 0,75 ÷ 2 = 100", () => {
  assert.equal(D(nestle), 25);
  assert.equal(X(nestle), 100);
});

caso("Sin descuento no inventa nada: X = precio / factor", () => {
  assert.equal(X({ cantidad: 3, precio_unitario: 6425, descuento_pct: 0, importe_total: 19275, factor_unidad: 1 }), 6425);
  assert.equal(X({ cantidad: 1, precio_unitario: 1000, importe_total: 1000 }), 1000);
});

caso("Dto no capturado: se deriva del importe (100 bruto, 92 neto → 8%)", () => {
  assert.equal(D({ cantidad: 1, precio_unitario: 100, descuento_pct: 0, importe_total: 92 }), 8);
  assert.equal(X({ cantidad: 1, precio_unitario: 100, descuento_pct: 0, importe_total: 92 }), 100);
});

caso("Factor: el X es por unidad de stock (600 facturado, factor 3 → 200)", () => {
  assert.equal(X({ cantidad: 1, precio_unitario: 600, importe_total: 600, factor_unidad: 3 }), 200);
});

caso("Bonificación (Dto 99,98%) no tiene X", () => {
  assert.equal(X({ cantidad: 1, precio_unitario: 5000, descuento_pct: 99.98, importe_total: 1, factor_unidad: 1 }), 0);
});

caso("Renglones sin precio, cantidad o importe no tienen X", () => {
  assert.equal(X({ cantidad: 0, precio_unitario: 100, importe_total: 100 }), 0);
  assert.equal(X({ cantidad: 1, precio_unitario: 0, importe_total: 0 }), 0);
  assert.equal(X({ cantidad: 1, precio_unitario: 100, importe_total: 0 }), 0);
});

caso("Redondeo a 2 decimales", () => {
  assert.equal(X({ cantidad: 3, precio_unitario: 5951.05, descuento_pct: 8, importe_total: 17853.14, factor_unidad: 1 }), 6468.53);
  assert.equal(X({ cantidad: 7, precio_unitario: 100, importe_total: 700, factor_unidad: 3 }), 33.33);
});

console.log(`\n${ok}/${ok + fallos} casos OK`);
if (fallos) process.exitCode = 1;
