// Relevamiento local (lib/relevamiento.ts): objetivos y reglas del objetivo mínimo 1.
// Sin base ni red.
import assert from "node:assert/strict";
import { caso } from "./apoyo.mts";
import {
  ANOTACION_VACIA,
  estaCompleta,
  filaAObjeto,
  normalizarAnotacion,
  numeroStockReal,
  puedeMarcarBorrar,
  relevamientoACSV,
  relevamientoATexto,
  resumenRelevamiento,
  type FilaRelevamiento,
} from "../lib/relevamiento.ts";

const fila = (a: Partial<FilaRelevamiento["anotacion"]>): FilaRelevamiento => ({
  id_producto: 7,
  nombre: "Alimento prueba 15 kg",
  codigo: "779000",
  stockSistema: 3,
  stockConfirmadoAt: null,
  visibleWeb: true,
  proveedorSistema: "Proveedor Sistema SA",
  anotacion: { ...ANOTACION_VACIA, ...a },
});

await caso("el stock real se parsea con coma y rechaza negativos", () => {
  assert.equal(numeroStockReal("0"), 0);
  assert.equal(numeroStockReal(" 2,5 "), 2.5);
  assert.equal(numeroStockReal(""), null);
  assert.equal(numeroStockReal("-1"), null);
  assert.equal(numeroStockReal("abc"), null);
});

await caso("BORRARLO solo con stock real 0, y se cae si el stock deja de ser 0", () => {
  assert.ok(puedeMarcarBorrar({ ...ANOTACION_VACIA, stockReal: "0" }));
  assert.ok(!puedeMarcarBorrar({ ...ANOTACION_VACIA, stockReal: "2" }));
  assert.ok(!puedeMarcarBorrar(ANOTACION_VACIA));
  assert.equal(normalizarAnotacion({ ...ANOTACION_VACIA, stockReal: "2", borrar: true }).borrar, false);
  assert.equal(normalizarAnotacion({ ...ANOTACION_VACIA, stockReal: "0", borrar: true }).borrar, true);
});

await caso("stock distinto de 0 exige proveedor de ingreso; lista/web se exige salvo al borrar", () => {
  assert.ok(!estaCompleta(fila({ stockReal: "2", origen: "lista" })));
  assert.ok(estaCompleta(fila({ stockReal: "2", origen: "lista", proveedorIngreso: "Distribuidora X" })));
  assert.ok(estaCompleta(fila({ stockReal: "0", borrar: true })));
  assert.ok(!estaCompleta(fila({ stockReal: "0" })));
});

await caso("el resultado exporta solo lo anotado, sin tocar el sistema", () => {
  const filas = [
    fila({ stockReal: "0", borrar: true }),
    { ...fila({ stockReal: "4", origen: "web", proveedorIngreso: "Proveedor Web" }), id_producto: 8, nombre: "Juguete prueba" },
    { ...fila({}), id_producto: 9, nombre: "Sin tocar" },
  ];
  const r = resumenRelevamiento(filas);
  assert.deepEqual(r, { contados: 2, aBorrar: 1, conStock: 1, sinProveedor: 0, sinOrigen: 0, completos: 2 });

  const csv = relevamientoACSV(filas);
  assert.ok(csv.startsWith("\uFEFFid_producto;nombre"));
  assert.ok(csv.includes("Alimento prueba 15 kg"));
  assert.ok(!csv.includes("Sin tocar"), "las filas sin anotar no salen en el resultado");

  const texto = relevamientoATexto(filas);
  assert.ok(texto.includes("MARCAR PARA BORRAR"));
  assert.ok(texto.includes("costo en: web"));
  assert.ok(!texto.includes("Sin tocar"));

  assert.equal(filaAObjeto(filas[0]).marcar_para_borrar, "Sí");
  assert.equal(filaAObjeto(filas[0]).stock_real_contado, 0);
});
