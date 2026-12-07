// Prueba simulada de lib/scripts/importar-lista.ts con un cliente Supabase falso (no se conecta a ninguna base).
// Valida las reglas de precios y que cada tabla/columna usada exista en supabase/schema/schema.sql.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO, clienteFalso, validarContraEsquema, caso, informar, type Llamada, type Responder } from "./apoyo.mts";

const mod: typeof import("../lib/scripts/importar-lista") = await import(pathToFileURL(`${REPO}/lib/scripts/importar-lista.ts`).href);
const reglas: typeof import("../lib/reglas-precios") = await import(pathToFileURL(`${REPO}/lib/reglas-precios.ts`).href);
const { importarLista, parsearCsv, parsearNumero, resolverColumnas } = mod;

// --- Datos (márgenes iguales a los cargados en margenes_categoria) ---
const MARGENES = [
  { categoria: "ALIMENTOS", presentacion: "No", margen: 35 },
  { categoria: "ARTICULOS", presentacion: "No", margen: 55 },
  { categoria: "QUIMICOS", presentacion: "250 cc", margen: 55 },
  { categoria: "QUIMICOS", presentacion: "No", margen: 55 },
];
const ALIAS = [
  { descripcion_original: "Cat Chow Gato 15kg", id_producto: 11 },
  { descripcion_original: "Dog Pro Adulto 20kg", id_producto: 12 },
  { descripcion_original: "Shampoo Perro 250cc", id_producto: 13 },
  { descripcion_original: "Cosa rara", id_producto: 17 },
];
const CODIGOS = [
  { codigo_proveedor: "A-100", id_producto: 14 },
  { codigo_proveedor: "X-1", id_producto: 15 }, { codigo_proveedor: "X-1", id_producto: 16 },
];
// Precio = costo × (1 + IVA + percepción + retención) × (1 + margen) (planilla Prod). Cat Chow con 2,5% + 3% como Nestlé.
const prod = (id: number, nombre: string, categoria: string, es_fraccion = false, tipo_fraccion: string | null = null, percepcion_pct = 0, retencion_pct = 0, costo_base: number | null = null) =>
  ({ id_producto: id, nombre, categoria, es_fraccion, tipo_fraccion, estado: "ACTIVO", tiene_iva: true, percepcion_pct, retencion_pct, ...(costo_base != null ? { costo_base } : {}) });
// Costo base LIMPIO (productos.costo_base). El 13 no lo tiene a propósito: debe quedar "sin costo previo" (0), sin inventar comparación.
const PRODUCTOS = [
  prod(11, "Cat Chow Gato 15kg", "ALIMENTOS", false, null, 2.5, 3, 1000), prod(12, "Dog Pro Adulto 20kg", "ALIMENTOS", false, null, 0, 0, 2000),
  prod(13, "Shampoo Perro 250cc", "QUÍMICOS", true, "250 cc"), prod(14, "Comedero", "ARTÍCULOS", false, null, 0, 0, 500), prod(17, "Cosa rara", "VARIOS", false, null, 0, 0, 100),
];
const precio = (id: number, costo: number, margen: number, pub: number) =>
  ({ id_producto: id, costo_unitario: costo, margen_publico: margen, precio_publico: pub, margen_reventa: 0, precio_reventa: Math.round(pub * 0.93) });
const PRECIOS = [precio(11, 1000, 40, 1400), precio(12, 2000, 0, 3200), precio(14, 500, 55, 800), precio(17, 100, 0, 0)]; // 13 sin fila

const CSV = [
  "Código;Descripción;Precio;Dto",
  ";Cat Chow Gato 15kg;$ 1.100,00;0", // alias exacto, margen del producto, sube
  ";DOG PRO  adulto 20kg;1.800,00;10", // alias normalizado, margen de categoría, baja (1800 vs costo_base 2000; el 10% de lista es descuento aparte)
  "S-1;Shampoo Perro 250cc;300;", // fraccionado "250 cc", sin fila en precios
  "A-100;Comedero;1000;0", // por código de comprobante; +100% → sospechosa
  "X-1;Ambiguo;10;0", // código en dos productos
  ";Sin vinculo;50;0",
  ';"Cat Chow Gato 15kg";999;0', // repetido
  ";Vacio;;0",
  ";Cosa rara;120;0", // categoría sin margen
].join("\n");

const MAPEO = { tipo_origen: "CSV", columna_codigo: "Código", columna_descripcion: "descripcion", columna_precio: "PRECIO", columna_descuento: "Dto", separador_csv: ";", fila_inicio: 1 };
const entrada = { id_proveedor: 7, contenido: CSV, nombre_lista: "Lista octubre", fecha_lista: "2026-10-20", mapeo: MAPEO, usuario: "Prueba" };

type Esc = { es_admin?: boolean; precios?: typeof PRECIOS; productos?: typeof PRODUCTOS; mapeoTabla?: Record<string, unknown> };
const responder = (e: Esc = {}): Responder => (l) => {
  if (l.tipo === "rpc") return { data: l.nombre === "es_admin" ? e.es_admin ?? true : null, error: null };
  const ids = (l.filtros.find((f) => f[0] === "in")?.[2] ?? []) as number[];
  switch (`${l.nombre}:${l.op}`) {
    case "proveedores:select": return { data: { id_proveedor: 7 }, error: null };
    case "configuraciones_mapeo:select": return { data: e.mapeoTabla ?? null, error: null };
    case "alias_producto_proveedor:select": return { data: ALIAS, error: null };
    case "items_compra:select": return { data: CODIGOS, error: null };
    case "productos:select": return { data: (e.productos ?? PRODUCTOS).filter((p) => ids.includes(p.id_producto)), error: null };
    case "precios:select": return { data: (e.precios ?? PRECIOS).filter((p) => ids.includes(p.id_producto)), error: null };
    case "margenes_categoria:select": return { data: MARGENES, error: null };
  }
  return { data: null, error: null };
};
const escrituras = (log: Llamada[]) => log.filter((l) => l.op && l.op !== "select");
const fila = (r: Awaited<ReturnType<typeof importarLista>>, n: number) => r.filas.find((f) => f.fila === n)!;

await caso("reglas compartidas: redondeo a la centena, reventa 93%, margen y descuento", () => {
  assert.equal(reglas.precioPublico(1100, 40), 1600);
  assert.equal(reglas.precioPublico(1000, 40), 1400); // exacto no sube
  assert.equal(reglas.precioReventa(1600), 1488);
  assert.equal(reglas.costoConDescuento(2000, 10), 1800);
  assert.equal(Math.round(reglas.margenDe(1600, 1100) * 100) / 100, 45.45);
  assert.equal(reglas.margenSugerido(MARGENES, { categoria: "ARTÍCULOS", es_fraccion: false, tipo_fraccion: null }), 55);
  assert.equal(reglas.margenSugerido(MARGENES, { categoria: "Químicos", es_fraccion: true, tipo_fraccion: "250 CC" }), 55);
  assert.equal(reglas.margenSugerido(MARGENES, { categoria: "VARIOS", es_fraccion: false, tipo_fraccion: null }), null);
});

await caso("fórmula de la planilla Prod: costo con IVA + percepción + retención, x1/x3/x5 y reventa por categoría", () => {
  assert.equal(reglas.costoConImpuestos(1000, { tiene_iva: true }), 1210);
  assert.equal(reglas.costoConImpuestos(1000, { tiene_iva: true, percepcion_pct: 2.5, retencion_pct: 3 }), 1265);
  assert.equal(reglas.costoConImpuestos(1000, { tiene_iva: false }), 1000);
  // 4 Huellas Adulto 20 kg de la planilla: 25.211 − 10% = 22.689,9 → con IVA 27.454,8 → × 1,41 = 38.711 → 38.800
  assert.equal(reglas.precioPublico(reglas.costoConImpuestos(22689.9, { tiene_iva: true }), 41), 38800);
  const M = [{ categoria: "ALIMENTOS", presentacion: "kg", margen: 80 }, { categoria: "ALIMENTOS", presentacion: "x3", margen: 63 }, { categoria: "ALIMENTOS", presentacion: "x5", margen: 56 }];
  assert.equal(reglas.margenSugerido(M, { categoria: "Alimentos", es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 3 }), 63);
  assert.equal(reglas.margenSugerido(M, { categoria: "Alimentos", es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 5 }), 56);
  assert.equal(reglas.margenSugerido(M, { categoria: "Alimentos", es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 1 }), 80); // sin x1: la del tipo
  assert.equal(reglas.pctReventa("ARTÍCULOS"), 87);
  assert.equal(reglas.pctReventa("Alimentos"), 93);
  assert.equal(reglas.margenDe(2420, 1210), 100);
});

await caso("números y CSV: formato argentino, comillas y separador", () => {
  assert.equal(parsearNumero("$ 1.234,56"), 1234.56);
  assert.equal(parsearNumero("1,234.56"), 1234.56);
  assert.equal(parsearNumero("1.500"), 1500);
  assert.equal(parsearNumero("12.5"), 12.5);
  assert.equal(parsearNumero(""), null);
  assert.deepEqual(parsearCsv('a;"b;c";"d ""e"""\r\n1;2;3', ";"), [["a", "b;c", 'd "e"'], ["1", "2", "3"]]);
});

await caso("columnas por cabecera (sin tildes ni mayúsculas) o por letra/número", () => {
  const f = parsearCsv(CSV, ";");
  assert.deepEqual(resolverColumnas(f, MAPEO), { desde: 1, codigo: 0, descripcion: 1, precio: 2, descuento: 3, precioSugerido: -1, kg: -1 });
  const sinCab = { ...MAPEO, columna_codigo: "A", columna_descripcion: "B", columna_precio: "3", columna_descuento: null, fila_inicio: 2 };
  assert.deepEqual(resolverColumnas(f, sinCab), { desde: 1, codigo: 0, descripcion: 1, precio: 2, descuento: -1, precioSugerido: -1, kg: -1 });
});

await caso("cabecera no está en la fila 1: se busca por nombre y tolera encabezados partidos", () => {
  // Lista tipo Nestlé: títulos arriba y el encabezado cortado en dos renglones por el OCR.
  const filas = [
    ["LISTA DE PRECIOS N. 116 / NG"],
    ["VIGENCIA 18 de Diciembre de 2026"],
    ["PRODUCTO", "CODIGO", "PESO (KGS)", "UNIDADES POR BULTO", "PRECIO LISTA (POR BULTO", "PRECIO LISTA (POR UNIDAD", "PRECIO SUGERIDO AL PUBLICO"],
    ["", "", "", "", "(SIN IVA)", "(SIN IVA)", "POR UNIDAD"],
    ["Alimento Perro 15kg", "123", "15", "1", "1000", "900", "1500"],
  ];
  const m = {
    ...MAPEO, columna_codigo: "CODIGO", columna_descripcion: "PRODUCTO", columna_descuento: null,
    columna_precio: "PRECIO LISTA (POR UNIDAD SIN IVA)", columna_kg: "PESO (KGS)", columna_precio_sugerido: "PRECIO SUGERIDO AL PUBLICO POR UNIDAD",
  };
  assert.deepEqual(resolverColumnas(filas, m), { desde: 4, codigo: 1, descripcion: 0, precio: 5, descuento: -1, precioSugerido: 6, kg: 2 });
});

await caso("simulación: aplica las reglas a cada fila y no escribe nada", async () => {
  const { sb, log } = clienteFalso(responder());
  const r = await importarLista(sb, entrada);
  validarContraEsquema(log);
  assert.equal(r.estado, "simulado");
  assert.equal(escrituras(log).length, 0);
  const a = fila(r, 2);
  assert.deepEqual([a.id_producto, a.vinculo, a.costo_nuevo, a.margen, a.margen_origen, a.precio_publico_nuevo, a.precio_reventa_nuevo, a.tipo_cambio],
    [11, "alias", 1100, 40, "actual", 2000, 1860, "AUMENTO_GENERAL"]); // 1100 × 1,265 × 1,40 = 1948 → 2000
  const b = fila(r, 3);
  // Baja del costo base limpio (2000 → 1800): no se aplica, queda para confirmar en Productos → Costo bajó.
  assert.deepEqual([b.id_producto, b.estado, b.costo_anterior, b.costo_nuevo, b.precio_publico_nuevo, b.variacion_costo_pct],
    [12, "baja", 2000, 1800, null, -10]);
  assert.match(b.detalle, /Costo bajó/);
  const c = fila(r, 4);
  assert.deepEqual([c.id_producto, c.costo_anterior, c.margen, c.precio_publico_nuevo, c.tipo_cambio], [13, 0, 55, 600, "AUMENTO_GENERAL"]); // sin costo_base => "sin costo previo" (0); 300 × 1,21 × 1,55 = 563 → 600
  assert.deepEqual([fila(r, 5).estado, fila(r, 5).vinculo, fila(r, 5).variacion_costo_pct], ["sospechosa", "codigo_comprobante", 100]);
  assert.equal(fila(r, 6).estado, "sin_vincular"); assert.match(fila(r, 6).detalle, /2 productos distintos/);
  assert.equal(fila(r, 7).estado, "sin_vincular");
  assert.equal(fila(r, 8).estado, "invalida"); assert.match(fila(r, 8).detalle, /repetido.*fila 2/);
  assert.equal(fila(r, 9).estado, "invalida");
  assert.equal(fila(r, 10).estado, "sin_margen");
  assert.deepEqual(r.resumen, { aplicar: 2, baja: 1, sospechosa: 1, sin_vincular: 2, invalida: 2, sin_margen: 1 });
});

await caso("aplicar: precios, historiales y tipo_cambio según el check de historial_precios", async () => {
  const { sb, log } = clienteFalso(responder());
  const r = await importarLista(sb, entrada, { aplicar: true });
  validarContraEsquema(log);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.filas.filter((f) => f.estado === "error")));
  const w = escrituras(log);
  const de = (t: string, op: string) => w.filter((l) => l.nombre === t && l.op === op);
  assert.deepEqual(de("precios", "update").map((l) => l.filtros[0][2]), [11]); // 12 baja: no se aplica
  const ins = de("precios", "insert")[0].datos as Record<string, number>;
  assert.deepEqual([ins.id_producto, ins.costo_unitario, ins.precio_publico, ins.precio_reventa, ins.margen_publico], [13, 363, 600, 558, 65.29]); // precios.costo_unitario = Total Y (300 × 1,21 = 363); margen sobre el Total
  const hp = de("historial_precios", "insert").map((l) => l.datos as Record<string, unknown>);
  assert.deepEqual(hp.map((h) => [h.id_producto, h.tipo_cambio, h.precio_anterior, h.precio_nuevo]),
    [[11, "AUMENTO_GENERAL", 1400, 2000], [13, "AUMENTO_GENERAL", null, 600]]);
  assert.ok(hp.every((h) => ["COMPROBANTE", "MANUAL", "AUMENTO_GENERAL", "DESCUENTO"].includes(h.tipo_cambio as string)));
  const hc = de("historial_costos", "insert").map((l) => l.datos as Record<string, unknown>);
  assert.deepEqual(hc.map((h) => [h.id_producto, h.costo_anterior, h.costo_nuevo, h.origen_cambio]),
    [[11, 1000, 1100, "LISTA Lista octubre"], [13, 0, 300, "LISTA Lista octubre"]]);
  const hcp = de("historial_costos_producto", "upsert");
  // La baja (12) también guarda el precio de lista: es lo que lee v_costos_bajaron.
  assert.deepEqual(hcp.map((l) => [(l.datos as Record<string, unknown>).id_producto, (l.datos as Record<string, unknown>).precio_unitario, (l.datos as Record<string, unknown>).tipo_fuente]).sort(),
    [[11, 1100, "lista"], [12, 1800, "lista"], [13, 300, "lista"]]);
  assert.equal(de("productos", "update").length, 2);
  // productos.costo_base = costo base LIMPIO (precio de lista sin descuento ni IVA); el descuento de lista 0 no se propaga.
  const pu = de("productos", "update").map((l) => ({ id: l.filtros[0][2], ...(l.datos as Record<string, unknown>) })) as Array<Record<string, unknown>>;
  assert.deepEqual(pu.map((p) => [p.id, p.costo_base, "descuento_pct" in p]), [[11, 1100, false], [13, 300, false]]);
  assert.ok(!w.some((l) => [14, 15, 16, 17].includes(Number(l.filtros[0]?.[2]))), "no toca sospechosas, sin vínculo ni sin margen");
});

await caso("segunda pasada con los costos ya cargados: todo sin cambio", async () => {
  const yaCargados = [precio(11, 1391.5, 43.73, 2000), precio(12, 1800, 37.74, 3000), precio(13, 363, 65.29, 600), precio(14, 500, 55, 800), precio(17, 100, 0, 0)];
  const conBase = [prod(11, "Cat Chow Gato 15kg", "ALIMENTOS", false, null, 2.5, 3, 1100), { ...prod(12, "Dog Pro Adulto 20kg", "ALIMENTOS", false, null, 0, 0, 1800), descuento_pct: 10 }, // el 10% de la lista ya está cargado en el producto
    prod(13, "Shampoo Perro 250cc", "QUÍMICOS", true, "250 cc", 0, 0, 300), prod(14, "Comedero", "ARTÍCULOS", false, null, 0, 0, 500), prod(17, "Cosa rara", "VARIOS", false, null, 0, 0, 100)];
  const { sb, log } = clienteFalso(responder({ precios: yaCargados, productos: conBase }));
  const r = await importarLista(sb, entrada, { aplicar: true });
  assert.deepEqual([fila(r, 2).estado, fila(r, 3).estado, fila(r, 4).estado], ["sin_cambio", "sin_cambio", "sin_cambio"]);
  // Sin cambios de precios ni historial; si ninguna fila cambió, no se registra importación (listas_importadas).
  assert.deepEqual(escrituras(log).map((l) => l.nombre), []);
});

await caso("descuento de lista válido (> 0) se propaga a futuro aunque el costo base no cambie; 0 no inventa nada", async () => {
  const csv = ["Código;Descripción;Precio;Dto",
    ";Cat Chow Gato 15kg;1.000,00;12", // mismo costo base (1000), descuento nuevo 12%
    ";Dog Pro Adulto 20kg;2.000,00;0", // mismo costo base (2000), descuento 0 => sin cambio, no se inventa ni se borra
  ].join("\n");
  const { sb, log } = clienteFalso(responder());
  const sim = await importarLista(sb, { ...entrada, contenido: csv });
  assert.equal(sim.estado, "simulado");
  assert.deepEqual([fila(sim, 2).estado, fila(sim, 3).estado], ["aplicar", "sin_cambio"]);
  assert.equal(escrituras(log).length, 0);
  const { sb: sb2, log: log2 } = clienteFalso(responder());
  const r = await importarLista(sb2, { ...entrada, contenido: csv }, { aplicar: true });
  validarContraEsquema(log2);
  assert.equal(r.estado, "aplicado", JSON.stringify(r.filas.filter((f) => f.estado === "error")));
  const w = escrituras(log2);
  const pu = w.filter((l) => l.nombre === "productos" && l.op === "update").map((l) => ({ id: l.filtros[0][2], ...(l.datos as Record<string, unknown>) })) as Array<Record<string, unknown>>;
  assert.deepEqual(pu.map((p) => [p.id, p.costo_base, p.descuento_pct]), [[11, 1000, 12]]); // solo el producto con descuento válido
  assert.equal(w.filter((l) => l.nombre === "historial_costos").length, 0, "no registra un cambio de costo que no existió");
  const pr = w.filter((l) => l.nombre === "precios" && l.op === "update").map((l) => l.datos as Record<string, number>)[0];
  assert.equal(pr.costo_unitario, Math.round(1000 * (1 - 0.12) * (1 + 0.21 + 0.025 + 0.03) * 100) / 100); // Total Y: impuestos sobre el costo ya descontado
});

await caso("lista con IVA incluido: el costo base usa la alícuota elegida (10,5 / 21 / 27); sin alícuota válida, 21; sin IVA incluido no divide", async () => {
  const costo = async (extra: Record<string, unknown>) => {
    const { sb } = clienteFalso(responder());
    const r = await importarLista(sb, { ...entrada, ...extra });
    return fila(r, 2).costo_nuevo;
  };
  assert.equal(await costo({}), 1100); // sin IVA incluido: precio de la lista
  assert.equal(await costo({ lista_con_iva: true }), Math.round(1100 / 1.21 * 100) / 100);
  assert.equal(await costo({ lista_con_iva: true, lista_iva_pct: 10.5 }), Math.round(1100 / 1.105 * 100) / 100);
  assert.equal(await costo({ lista_con_iva: true, lista_iva_pct: 27 }), Math.round(1100 / 1.27 * 100) / 100);
  assert.equal(await costo({ lista_con_iva: true, lista_iva_pct: 15 }), Math.round(1100 / 1.21 * 100) / 100); // alícuota no válida => 21
});

await caso("mapeo desde configuraciones_mapeo: debe ser del mismo proveedor y activo", async () => {
  const { sb } = clienteFalso(responder({ mapeoTabla: { ...MAPEO, id_mapeo: 1, id_proveedor: 9, activo: true } }));
  const r = await importarLista(sb, { ...entrada, mapeo: undefined, id_mapeo: 1 });
  assert.equal(r.estado, "invalido"); assert.match(r.errores[0], /otro proveedor/);
  const { sb: sb2, log } = clienteFalso(responder({ mapeoTabla: { ...MAPEO, id_mapeo: 1, id_proveedor: 7, activo: true } }));
  const r2 = await importarLista(sb2, { ...entrada, mapeo: undefined, id_mapeo: 1 });
  validarContraEsquema(log);
  assert.equal(r2.estado, "simulado");
});

await caso("sin sesión de administrador: no lee ni escribe tablas", async () => {
  const { sb, log } = clienteFalso(responder({ es_admin: false }));
  const r = await importarLista(sb, entrada, { aplicar: true });
  assert.equal(r.estado, "sin_permiso");
  assert.ok(log.every((l) => l.tipo === "rpc"));
});

await caso("entrada inválida: no llama a Supabase", async () => {
  const { sb, log } = clienteFalso(responder());
  const r = await importarLista(sb, { ...entrada, fecha_lista: "20/10/2026", contenido: "" });
  assert.equal(r.estado, "invalido"); assert.equal(log.length, 0);
});

informar();
