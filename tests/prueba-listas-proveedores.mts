// Matching de listas manuales (Nestlé, Zamparo, Royale) contra los alias reales del proveedor, con el importador.
// Datos de alias/productos/precios/márgenes copiados de la base (consulta del 2026-10-23). Ver fixtures/listas/LEEME.md.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO, clienteFalso, validarContraEsquema, caso, informar, type Responder } from "./apoyo.mts";

const { importarLista, parsearCsv }: typeof import("../lib/scripts/importar-lista") = await import(pathToFileURL(`${REPO}/lib/scripts/importar-lista.ts`).href);
const FIX = `${REPO}/tests/fixtures/listas`;

// margenes_categoria real. ALIMENTOS/"kg" = 55 se agregó el 2026-10-23 (migración 20261023_margen_alimentos_kg).
const MARGENES = [
  ["ALIMENTOS", "kg", 55], ["ALIMENTOS", "No", 35], ["ALIMENTOS", "x1", 55], ["ALIMENTOS", "x3", 50], ["ALIMENTOS", "x5", 45],
  ["ARTICULOS", "No", 55], ["ARTICULOS", "x1", 45], ["ARTICULOS", "x3", 35], ["ARTICULOS", "x5", 25],
  ["QUIMICOS", "1 litro", 35], ["QUIMICOS", "250 cc", 55], ["QUIMICOS", "5 litros", 25], ["QUIMICOS", "500 cc", 45], ["QUIMICOS", "No", 55],
].map(([categoria, presentacion, margen]) => ({ categoria, presentacion, margen }));

// alias real → producto real (todos ALIMENTOS, fraccionados por "kg", costo y margen 0 en precios).
const PROV: Record<string, { id: number; alias: [string, number, string, number][] }> = {
  nestle: { id: 20, alias: [
    ["CAT CHOW Adulto Carne Pollo 8kg AR", 1029, "Cat Chow Carne - Gato 8Kgrs", 61700],
    ["CAT CHOW Adulto Pescado 8kg", 1021, "Cat Chow Pescado - Gato 8Kgrs", 61700],
    ["CAT CHOW Gatitos Pes Car Veg 15kg AR", 1119, "Cat Chow - Gatito 15Kgrs", 116100],
    ["DOG CHOW MnSml Triple Protein 8kg AR", 1030, "Dog Chow Raza Pequeña - Adulto 8Kgrs", 34800],
    ["DOGUI Adultos 8kg AR", 1032, "Dogui Cereales - Adulto 8Kgrs", 24000],
  ] },
  zamparo: { id: 27, alias: [
    ["ARENA MAGNUM AGLUTINANTE X 20KGS. LIMON", 1197, "Aglutinantes - Cereales 20Kgrs", 14700],
    ["MAIZ PARTIDO X 20 KGS", 1184, "Granza - Cereales 20Kgrs", 13700],
    ["ARROZ CON CONDIMENTOS X 15KGS.", 1133, "Arroz Saborizado - Cereales 15Kgrs", 19700],
    ["ALIMENTO BALANCEADO X 20 KGS (ARR1/2).", 1177, "Arroz Partido - Cereales 20Kgrs", 18600],
  ] },
};

const responder = (p: typeof PROV[string], margenes: typeof MARGENES): Responder => (l) => {
  if (l.tipo === "rpc") return { data: true, error: null };
  const ids = (l.filtros.find((f) => f[0] === "in")?.[2] ?? []) as number[];
  const de = p.alias.filter(([, id]) => ids.includes(id));
  switch (`${l.nombre}:${l.op}`) {
    case "proveedores:select": return { data: { id_proveedor: p.id }, error: null };
    case "alias_producto_proveedor:select": return { data: p.alias.map(([d, id]) => ({ descripcion_original: d, id_producto: id })), error: null };
    case "items_compra:select": return { data: [], error: null };
    case "productos:select": return { data: de.map(([, id, nombre]) => ({ id_producto: id, nombre, categoria: "ALIMENTOS", es_fraccion: true, tipo_fraccion: "kg", estado: "ACTIVO", tiene_iva: true, percepcion_pct: 0, retencion_pct: 0 })), error: null };
    case "precios:select": return { data: de.map(([, id, , pub]) => ({ id_producto: id, costo_unitario: 0, margen_publico: 0, precio_publico: pub, margen_reventa: 0, precio_reventa: 0 })), error: null };
    case "margenes_categoria:select": return { data: margenes, error: null };
  }
  return { data: null, error: null };
};

const MAPEO = { tipo_origen: "CSV", separador_csv: ";", fila_inicio: 1, columna_descripcion: "1", columna_precio: "2", columna_codigo: null, columna_descuento: null };
const importar = (nombre: string, margenes = MARGENES) => {
  const { sb, log } = clienteFalso(responder(PROV[nombre], margenes));
  return importarLista(sb, { id_proveedor: PROV[nombre].id, contenido: readFileSync(`${FIX}/${nombre}.txt`, "utf8"), nombre_lista: `Prueba ${nombre}`, fecha_lista: "2026-10-23", mapeo: MAPEO })
    .then((r) => { validarContraEsquema(log); return r; });
};

for (const nombre of ["nestle", "zamparo"]) {
  await caso(`${nombre}: vincula por alias aunque cambien mayúsculas y espacios; lo demás queda sin vincular`, async () => {
    const r = await importar(nombre);
    const esperados = PROV[nombre].alias.length;
    assert.equal(r.filas.filter((f) => f.vinculo === "alias").length, esperados, JSON.stringify(r.filas.map((f) => [f.descripcion, f.estado])));
    assert.equal(r.filas.filter((f) => f.estado === "sin_vincular").length, 1);
    assert.ok(r.filas.every((f) => f.estado !== "invalida"), "todas las filas se leen (precios con $, puntos y comas)");
  });

  await caso(`${nombre}: con ALIMENTOS/"kg" = 55% calcula costo y precio (margen de la categoría)`, async () => {
    const r = await importar(nombre);
    for (const f of r.filas.filter((x) => x.vinculo === "alias")) {
      assert.deepEqual([f.estado, f.margen, f.margen_origen], ["aplicar", 55, "categoria"], f.detalle);
      // Margen sobre el costo con IVA (planilla Prod): costo × 1,21 × 1,55.
      assert.equal(f.precio_publico_nuevo, Math.ceil(((Math.round(f.costo_nuevo! * 121) / 100) * 1.55) / 100) * 100);
    }
  });

  await caso(`${nombre}: sin la fila "kg" en margenes_categoria quedaba sin margen`, async () => {
    const r = await importar(nombre, MARGENES.filter((m) => m.presentacion !== "kg"));
    const vinc = r.filas.filter((f) => f.vinculo === "alias");
    assert.ok(vinc.every((f) => f.estado === "sin_margen"), vinc.map((f) => f.estado).join(","));
    assert.match(vinc[0].detalle, /ALIMENTOS \/ kg/);
  });
}

await caso("royale: no hay proveedor ni alias, no hay datos de prueba", () => {
  assert.ok(!existsSync(`${FIX}/royale.txt`), "si se agrega royale.txt hay que sumar sus alias reales a PROV");
});

// Listas reales (opcional): si están en fixtures/listas/reales, se informa cuántas filas se pueden leer.
const reales: string[] = [];
for (const n of ["nestle", "zamparo", "royale"]) for (const ext of ["txt", "csv"]) {
  const f = `${FIX}/reales/${n}.${ext}`;
  if (!existsSync(f)) continue;
  await caso(`lista real ${n}.${ext}: se puede leer`, () => {
    const texto = readFileSync(f, "utf8");
    const sep = [";", "\t", "|", ","].find((s) => texto.split(/\r?\n/).slice(0, 10).some((l) => l.split(s).length >= 2)) ?? ";";
    const filas = parsearCsv(texto, sep).filter((x) => x.some((c) => c.trim()));
    reales.push(`${n}.${ext}: ${filas.length} filas (separador ${JSON.stringify(sep)})`);
    assert.ok(filas.length > 0);
  });
}
console.log(reales.length ? `Listas reales: ${reales.join(" · ")}` : "AVISO no hay listas reales en tests/fixtures/listas/reales (ver LEEME.md)");

informar();
