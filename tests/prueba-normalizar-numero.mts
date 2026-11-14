// Paridad de normalizarNumero: lib/scripts/procesar-comprobante.ts y supabase/functions/procesar-comprobante/index.ts.
// La Edge Function corre en Deno y no puede importar desde lib, así que su función se copia aquí literal y se compara.
// Si cambia una de las dos, esta prueba debe fallar. Sin base de datos.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const { normalizarNumero } = await import(pathToFileURL(`${REPO}/lib/scripts/procesar-comprobante.ts`).href);

// Copia literal de normNumero en supabase/functions/procesar-comprobante/index.ts.
const normNumeroEdge = (n: unknown) => {
  const m = String(n ?? "").match(/(\d{1,5})\D+(\d{1,8})/);
  return m ? `${m[1].padStart(4, "0")}-${m[2].padStart(8, "0")}` : (n ? String(n) : null);
};

// Detección de deriva: la Edge Function debe seguir conteniendo exactamente la misma expresión y formato.
const fuenteEdge = readFileSync(`${REPO}/supabase/functions/procesar-comprobante/index.ts`, "utf8");
for (const fragmento of [
  "String(n ?? \"\").match(/(\\d{1,5})\\D+(\\d{1,8})/)",
  "`${m[1].padStart(4, \"0\")}-${m[2].padStart(8, \"0\")}`",
]) {
  assert.ok(fuenteEdge.includes(fragmento), `La Edge Function ya no contiene: ${fragmento}`);
}
console.log("OK   Edge Function contiene la misma normalización");

const casos: [string, string][] = [
  ["0001-00012345", "0001-00012345"],
  ["1-12345", "0001-00012345"],
  ["Factura 00012-345678", "00012-00345678"],
  ["A 3 - 99", "0003-00000099"],
  // CASO CONOCIDO (no es un comportamiento deseado): un punto de venta de 6+ dígitos toma los últimos 5 dígitos.
  // Se fija aquí solo para que ambas copias sigan iguales; corregirlo es un cambio aparte, en las dos.
  ["12345678-1234", "45678-00001234"],
];

let fallos = 0;
for (const [entrada, esperado] of casos) {
  const lib = normalizarNumero(entrada);
  const edge = normNumeroEdge(entrada);
  try {
    assert.equal(lib, esperado);
    assert.equal(edge, esperado);
    console.log("OK  ", JSON.stringify(entrada), "->", esperado);
  } catch (e) {
    fallos++;
    console.log("FALLO", JSON.stringify(entrada), "lib:", lib, "edge:", edge, "esperado:", esperado);
  }
}
console.log(fallos === 0 ? "\nTodas las pruebas de normalizarNumero pasaron." : `\n${fallos} prueba(s) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
