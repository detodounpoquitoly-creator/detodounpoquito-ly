import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import type { SaphirusCard, SaphirusTotal } from "../lib/saphirus-catalogo";
import { REPO } from "./apoyo.mts";

const { totalesPorProducto, coincideCard } = await import(pathToFileURL(`${REPO}/lib/saphirus-catalogo.ts`).href);

const base = {
  id_producto: 959, aroma: "Angel", nombre: "Saphirus Aerosol", marca: "Saphirus", ean: "7798184680608",
  sku: "7798184680608", imagen_url: null, cantidad: 2, tamano: "Único", usuario_actualizacion: "v@x.com",
  fecha_actualizacion: "2026-11-27T12:00:00Z", producto_nombre: "Saphirus Aerosol genérico", stock_actual: 5, id: 1,
};
const cards: SaphirusCard[] = [
  base,
  { ...base, id: 2, aroma: "Lavanda", cantidad: 3 },
  { ...base, id: 3, id_producto: 960, aroma: "Atlantis", nombre: "Saphirus Textil", cantidad: 7, stock_actual: 4, producto_nombre: "Saphirus Textil genérico" },
];

const totales: SaphirusTotal[] = totalesPorProducto(cards);
assert.equal(totales.length, 2);
const aerosol = totales.find((t) => t.id_producto === 959)!;
assert.equal(aerosol.suma, 5);
assert.equal(aerosol.actual, 5);
assert.equal(aerosol.diferencia, 0);
assert.equal(aerosol.tarjetas, 2);
assert.equal(totales.find((t) => t.id_producto === 960)!.suma, 7);
console.log("OK   suma por genérico y diferencia");

assert.equal(coincideCard(cards[0], "lavanda"), false);
assert.equal(coincideCard(cards[1], "lavanda"), true);
assert.equal(coincideCard(cards[0], "7798184680608"), true);
assert.equal(coincideCard(cards[2], "atlantis"), true);
assert.equal(coincideCard({ ...cards[0], aroma: "Bebé" }, "bebe"), true);
assert.equal(coincideCard({ ...cards[0], aroma: "Bebé" }, "BEBÉ"), true);
console.log("OK   búsqueda por nombre, aroma y EAN, sin acentos");
