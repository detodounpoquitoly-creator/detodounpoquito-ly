import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const { leerSaphirus, enriquecerSaphirus, resumenSaphirus } = await import(pathToFileURL(`${REPO}/lib/saphirus-stock.ts`).href);

const csv = `\uFEFFid_producto_web;marca;familia;producto;tamaño;cantidad_total;aromas\n959;Saphirus;Aerosoles;Saphirus Aerosol;Único;1.234,50;12\n959;Saphirus;Aerosoles;Saphirus Aerosol;Único;2;3\n;Saphirus;Aerosoles;Sin vínculo;Único;4;1\n960;Walker;Textiles;Walker Textil;Único;-1;1\n`;
const lectura = leerSaphirus(csv);
assert.equal(lectura.detalle.length, 3);
assert.equal(lectura.detalle[0].id_producto, 959);
assert.equal(lectura.detalle[0].cantidad, 1236.5);
assert.equal(lectura.detalle[0].aromas, 15);
assert.equal(lectura.detalle[0].valida, true);
assert.equal(lectura.detalle[1].id_producto, null);
assert.equal(lectura.detalle[1].valida, false);
assert.equal(lectura.detalle[2].valida, false);
assert.deepEqual(lectura.resumen, { filas: 3, validas: 1, invalidas: 2, unidades: 1236.5 });
console.log("OK   CSV: agrupa por ID, suma cantidades y detecta inválidas");

const json = JSON.stringify({ stock: [
  { id_web: 959, marca: "Saphirus", familia: "Aerosoles", producto: "Saphirus Aerosol", aroma: "Angel", tamaño: "Único", cantidad: 2 },
  { id_web: 959, marca: "Saphirus", familia: "Aerosoles", producto: "Saphirus Aerosol", aroma: "Lavanda", tamaño: "Único", cantidad: 3 },
  { id_web: 961, marca: "Walker", familia: "Textiles", producto: "Walker Textil", aroma: "Único", tamaño: "Único", cantidad: 7 },
] });
const lecJson = leerSaphirus(json);
assert.equal(lecJson.detalle.length, 2);
assert.equal(lecJson.detalle.find((x: { id_producto: number | null }) => x.id_producto === 959)?.cantidad, 5);
assert.equal(lecJson.detalle.find((x: { id_producto: number | null }) => x.id_producto === 959)?.aromas, 2);
console.log("OK   JSON: conserva el detalle y agrupa los aromas");

const enriquecido = enriquecerSaphirus(lecJson.detalle, [
  { id_producto: 959, nombre: "Saphirus Aerosol genérico", stock_actual: 10, estado: "ACTIVO", imagen_url: "https://example.com/saphirus.jpg" },
  { id_producto: 961, nombre: "Walker Textil genérico", stock_actual: 4, estado: "INACTIVO" },
]);
assert.equal(enriquecido[0].nombre_producto, "Saphirus Aerosol genérico");
assert.equal(enriquecido[0].imagen_url, "https://example.com/saphirus.jpg");
assert.equal(enriquecido[0].valida, true);
assert.equal(enriquecido[1].valida, false);
assert.match(enriquecido[1].motivo || "", /INACTIVO/);
assert.equal(resumenSaphirus(enriquecido).validas, 1);
console.log("OK   Enriquecido: producto inexistente/inactivo no se puede aprobar");
