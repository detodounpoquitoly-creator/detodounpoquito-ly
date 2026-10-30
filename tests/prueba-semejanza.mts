// Prueba de la sugerencia por semejanza (lib/scripts/importar-lista.ts). Sin base de datos.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const mod: typeof import("../lib/scripts/importar-lista") = await import(pathToFileURL(`${REPO}/lib/scripts/importar-lista.ts`).href);
const { similitud, sugerir, normalizarTexto } = mod;

// Casos reales de Walker: la lista y el alias del sistema se escriben distinto.
assert.ok(similitud("Gamuzo Sintética", "GAMUZA SINTETICA") >= 0.6, "gamuza: tipeo/plural");
assert.ok(similitud("Silicone Aerosol 400 cc", "SILICONA AEROSOL") >= 0.6, "silicona aerosol");
assert.ok(similitud("Latas gel 80 gr", "LATAS GEL") >= 0.5, "latas gel");
// Misma familia pero distinta medida: tiene que bajar.
assert.ok(similitud("Fragancia Profesional 250 cc", "Fragancia Profesional 500 cc") < similitud("Fragancia Profesional 250 cc", "Fragancia Profesional 250 cc ") + 0.01, "medida distinta baja");
assert.ok(similitud("Fragancia Profesional 250 cc", "Fragancia Profesional 500 cc") < 0.9, "250 vs 500 no es igual");
assert.equal(similitud("Latas gel 80gr", "latas GEL 80 gr"), 1, "normaliza unidades, mayúsculas y pegado");
assert.equal(normalizarTexto("Walker Electric Rep. 3,2 cc"), "walker electric repuesto 3.2 ml");

const candidatos = [
  { id_producto: 1, nombre: "Silicone Aerosol 400 cc" },
  { id_producto: 2, nombre: "Silicone Líquida 500 cc" },
  { id_producto: 3, nombre: "Cepillo Camiones" },
  { id_producto: 1, nombre: "SILICONA AEROSOL" }, // alias del mismo producto: se queda el mejor puntaje
];
const s = sugerir("Silicone Aerosol 400 cc", candidatos);
assert.equal(s[0].id_producto, 1, "el mejor es el producto 1");
assert.equal(s.length, 1, "no repite producto y descarta la medida distinta (500 cc) y lo que no se parece");
assert.equal(sugerir("Producto inexistente XYZ", candidatos).length, 0, "sin parecido no sugiere nada");
console.log("OK    semejanza: casos Walker, medidas y sugerencias sin repetir");
console.log("\n1/1 casos OK");
