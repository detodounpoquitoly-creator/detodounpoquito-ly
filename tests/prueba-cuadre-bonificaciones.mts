// Cuadre de ítems con bonificaciones (lib/comprobante-cuadre.ts): cuadreItems.
// Función pura, sin base de datos: no escribe en producción.
// Verificado en producción (09/12): Balros incluye las bonificaciones en el subtotal;
// Dab S.R.L. (comp. 803) y Conecar las dejan afuera. Se aceptan las dos lecturas.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const CC = await import(pathToFileURL(`${REPO}/lib/comprobante-cuadre.ts`).href);
const { cuadreItems, esBonificacion } = CC;

let ok = 0, fallos = 0;
function caso(nombre: string, f: () => void) {
  try { f(); ok++; console.log("OK   ", nombre); } catch (e) { fallos++; console.log("FALLO", nombre, (e as Error).message); }
}

// Comprobante 803 (Dab S.R.L.): suma 267.259,46; subtotal del papel 267.247,61;
// las dos bonificaciones suman 6,36 + 5,49 = 11,85.
const c803 = [
  { importe: 127204.30, dto: 0 },
  { importe: 6.36, dto: 99.99 },
  { importe: 85147.11, dto: 0 },
  { importe: 54896.20, dto: 0 },
  { importe: 5.49, dto: 99.99 },
];
caso("803: cuadra sin las bonificaciones y marca la diferencia ($11,85)", () => {
  const c = cuadreItems(c803, 267247.61);
  assert.equal(c.suma, 267259.46);
  assert.equal(c.bonificaciones, 11.85);
  assert.equal(c.sumaSinBonificaciones, 267247.61);
  assert.equal(c.ok, true);
  assert.equal(c.excluyeBonificaciones, true);
});

caso("Balros (comp. 818): las bonificaciones vienen adentro del subtotal y también cuadra", () => {
  const items = [
    { importe_total: 1000, descuento_pct: 0 },
    { importe_total: 15.14, descuento_pct: 99.99 },
  ];
  const c = cuadreItems(items, 1015.14);
  assert.equal(c.ok, true);
  assert.equal(c.excluyeBonificaciones, false);
});

caso("Sin bonificaciones: el cuadre de siempre", () => {
  const c = cuadreItems([{ importe: 500, dto: 10 }, { importe: 500, dto: 0 }], 1000);
  assert.equal(c.bonificaciones, 0);
  assert.equal(c.ok, true);
  assert.equal(c.excluyeBonificaciones, false);
});

caso("Un descuadre real sigue sin cuadrar (no se tapa con las bonificaciones)", () => {
  const c = cuadreItems(c803, 267200);
  assert.equal(c.ok, false);
  assert.equal(c.excluyeBonificaciones, false);
});

caso("Tolerancia: $1 de redondeo pasa, en cualquiera de las dos lecturas", () => {
  assert.equal(cuadreItems(c803, 267259).ok, true);
  assert.equal(cuadreItems(c803, 267248.5).ok, true);
});

caso("Umbral de bonificación: Dto 90% sí, 89,99% no (mismo que costo-renglon)", () => {
  assert.equal(esBonificacion(90), true);
  assert.equal(esBonificacion(99.99), true);
  assert.equal(esBonificacion(89.99), false);
  assert.equal(esBonificacion(0), false);
  assert.equal(esBonificacion(null), false);
});

console.log(`\n${ok}/${ok + fallos} casos OK`);
if (fallos) process.exitCode = 1;
