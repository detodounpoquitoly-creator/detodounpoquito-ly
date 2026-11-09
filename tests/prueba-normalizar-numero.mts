// Paridad de normalizarNumero: lib/scripts/procesar-comprobante.ts y supabase/functions/procesar-comprobante/index.ts.
// La Edge Function corre en Deno y no puede importar desde lib, así que su función se copia aquí literal y se compara.
// Si cambia una de las dos, esta prueba debe fallar. Sin base de datos.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const { normalizarNumero } = await import(pathToFileURL(`${REPO}/lib/scripts/procesar-comprobante.ts`).href);

// Copia literal de normNumero en supabase/functions/procesar-comprobante/index.ts.
const normNumeroEdge = (n: unknown) => {
  const m = String(n ?? "").match(/(\d{1,5})\D+(\d{1,8})/);
  return m ? `${m[1].padStart(4, "0")}-${m[2].padStart(8, "0")}` : (n ? String(n) : null);
};

const casos: [string, string][] = [
  ["0001-00012345", "0001-00012345"],
  ["1-12345", "0001-00012345"],
  ["Factura 00012-345678", "00012-00345678"],
  ["A 3 - 99", "0003-00000099"],
  // Punto de cuidado: un punto de venta de 6+ dígitos se corta y toma los últimos 5. Ambas copias hacen lo mismo.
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
