// Total Y de las altas nuevas (precios.costo_unitario, criterio b): costo base − descuento + IVA + percepciones.
// Función pura, sin base de datos: no escribe en producción.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO } from "./apoyo.mts";

const CC = await import(pathToFileURL(`${REPO}/lib/calculos-costos.ts`).href);
const { totalYAlta, calcular, costosHijo: H } = CC;
const RC = await import(pathToFileURL(`${REPO}/lib/recalcular-costo.ts`).href);

let ok = 0, fallos = 0;
function caso(nombre: string, f: () => void) {
  try { f(); ok++; console.log("OK   ", nombre); } catch (e) { fallos++; console.log("FALLO", nombre, (e as Error).message); }
}

caso("sin descuento (0 o vacío) no inventa descuento: 1000 + IVA 21% = 1210", () => {
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: 0, iva_pct: 21 }), 1210);
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: "", iva_pct: 21 }), 1210);
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 21 }), 1210);
});
caso("con descuento 10% e IVA 21%: (1000 − 100) + 21% = 1089", () => {
  assert.equal(totalYAlta({ costo_base: 1000, descuento_pct: 10, iva_pct: 21 }), 1089);
});
caso("IVA 10,5 y 27 usan su alícuota", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 10.5 }), 1105);
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 27 }), 1270);
});
caso("IVA No (iva_pct 0) no suma IVA", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 0, tiene_iva: false }), 1000);
});
caso("percepciones suman sobre el costo base: 1000 + 21% + 3% + 1% = 1250", () => {
  assert.equal(totalYAlta({ costo_base: 1000, iva_pct: 21, percepcion_pct: 3, retencion_pct: 1 }), 1250);
});
caso("misma fórmula que calcular() (importar-lista)", () => {
  const y = calcular({ X: 837.5, descPct: 7, ivaPct: 21, piibbPct: 2, pivaPct: 1 }).total;
  assert.equal(totalYAlta({ costo_base: 837.5, descuento_pct: 7, iva_pct: 21, percepcion_pct: 2, retencion_pct: 1 }), y);
});
// Factura real de Nestlé (07/12/2026): D1 5% y D2 13% sobre COSTO-01, D3 3% sobre COSTO-02, impuestos sobre COSTO-03.
caso("cadena de la factura Nestlé: 3 descuentos y impuestos sobre COSTO-03", () => {
  const r = calcular({ X: 39533.71, descPct: 5, desc2Pct: 13, desc3Pct: 3, ivaPct: 21, piibbPct: 0, pivaPct: 3 });
  assert.equal(r.costo01, 39533.71);
  assert.equal(r.desc01, 1976.69);
  assert.equal(r.desc02, 5139.38);
  assert.equal(r.costo02, 32417.64);
  assert.equal(r.desc03, 972.53);
  assert.equal(r.costo03, 31445.11);
  assert.equal(r.iva, 6603.47);
  assert.equal(r.piibb, 0);
  assert.equal(r.piva, 943.35);
  assert.equal(r.total, 38991.93);
  // La factura muestra 38.991,92 y unitario 2.599,46 (diferencia de un centavo por redondeos de línea).
  assert.ok(Math.abs(r.total - 38991.92) <= 0.02);
  assert.ok(Math.abs(r.total / 15 - 2599.46) <= 0.01);
  // Sin D2 ni D3 es la misma cadena de siempre con un solo descuento.
  const simple = calcular({ X: 1000, descPct: 10, ivaPct: 21, piibbPct: 0, pivaPct: 0 });
  assert.equal(simple.costo03, 900);
  assert.equal(simple.total, 1089);
});
caso("sin costo base devuelve el valor informado (no calcula)", () => {
  assert.equal(totalYAlta({ costo_base: null, iva_pct: 21 }, 500), 500);
  assert.equal(totalYAlta({ costo_base: 0, iva_pct: 21 }), 0);
});

// Presentaciones fraccionadas (x1/x3/x5) del formulario: su costo sale del Total Y de la bolsa, sin sumar impuestos dos veces.
const { presentacionFraccion, costoFraccion } = await import(pathToFileURL(`${REPO}/lib/reglas-precios.ts`).href);
const margenes = [{ categoria: "ALIMENTOS", presentacion: "x1", margen: 50 }];
caso("fracción: costo = Y de la bolsa / contenido × n (IVA 21%, sin descuento)", () => {
  const Y = totalYAlta({ costo_base: 1000, iva_pct: 21 });
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 21 } });
  assert.equal(r.costo, costoFraccion(Y, 10, 1));
  assert.equal(r.costo, 121);
});
caso("fracción: el precio usa el costo ya con impuestos (121 × 1,5 → 200)", () => {
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 21 } });
  assert.equal(r.precio, 200);
});
caso("fracción: IVA No no suma IVA (100)", () => {
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: false, iva_pct: 0 } });
  assert.equal(r.costo, 100);
});
caso("sugerencia posterior al alta: n=3 con IVA 10,5 = Y de la bolsa / contenido × 3 (sin sumar impuestos dos veces)", () => {
  const Y = totalYAlta({ costo_base: 1000, iva_pct: 10.5 });
  const r = presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 10, n: 3, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true, iva_pct: 10.5 } });
  assert.equal(r.costo, costoFraccion(Y, 10, 3));
  assert.equal(r.costo, 331.5);
});
caso("fracción: sin contenido o sin costo devuelve 0", () => {
  assert.equal(presentacionFraccion(margenes, { costoBolsa: 1000, contenidoBolsa: 0, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: { tiene_iva: true } }).costo, 0);
});

// Químicos: presentaciones en litros (0,25 / 0,5 / 1 / 5) y envase al final del precio (su Total Y, sin margen extra).
const R = await import(pathToFileURL(`${REPO}/lib/reglas-precios.ts`).href);
const margQ = [
  { categoria: "QUIMICOS", presentacion: "250 cc", margen: 55 }, { categoria: "QUIMICOS", presentacion: "500 cc", margen: 45 },
  { categoria: "QUIMICOS", presentacion: "1 litro", margen: 35 }, { categoria: "QUIMICOS", presentacion: "5 litros", margen: 25 },
];
const envases = { 879: 307.34, 880: 308.55, 878: 363, 877: 1047.86 };
const imp = { tiene_iva: true, iva_pct: 21 };
caso("químicos: margen por cantidad en litros (0,25 → 250 cc, 0,5 → 500 cc, 1 → 1 litro, 5 → 5 litros)", () => {
  const m = (c: number) => R.margenSugerido(margQ, { categoria: "QUÍMICOS", es_fraccion: true, tipo_fraccion: "litros", cantidad_fraccion: c });
  assert.deepEqual([m(0.25), m(0.5), m(1), m(5)], [55, 45, 35, 25]);
});
caso("químicos: opciones de presentación en litros", () => {
  assert.deepEqual(R.opcionesPresentacion("QUÍMICOS", null), [0.25, 0.5, 1, 5]);
  assert.deepEqual(R.opcionesPresentacion("ALIMENTOS", null), [1, 3, 5]);
});
caso("hijo fraccionado: misma definición que el padre (costo_base limpio y Total Y calculado por separado)", () => {
  const padre = { costo_base: 1000, descuento_pct: 0, iva_pct: 21, percepcion_pct: 0, retencion_pct: 0 };
  assert.deepEqual(H(padre, 10, 1), { costo_base: 100, total: 121 }); // X = 1000/10×1 (sin IVA) · Y = 100 + 21%
  assert.deepEqual(H({ ...padre, descuento_pct: 10 }, 10, 3), { costo_base: 300, total: 326.7 }); // 300 − 30 (10%) → 270 + 21% de 270
  assert.deepEqual(H({ ...padre, iva_pct: 10.5, percepcion_pct: 3 }, 10, 1), { costo_base: 100, total: 113.5 });
  assert.deepEqual(H({ ...padre, costo_base: null }, 10, 1), { costo_base: 0, total: 0 }); // sin costo base del padre no se inventa nada
  assert.deepEqual(H(padre, 0, 1), { costo_base: 0, total: 0 }); // sin contenido tampoco
});
const { cuerpoCosto } = await import(pathToFileURL(`${REPO}/lib/costo-cliente.ts`).href);
caso("escritura de costos desde pantallas: se manda el costo BASE con las condiciones del producto (0% = 0, nunca un descuento inventado)", () => {
  assert.deepEqual(cuerpoCosto(7, 1000, { descuento_pct: 0, iva_pct: 21, percepcion_pct: 0, retencion_pct: 0 }),
    { id_producto: 7, X: 1000, descPct: 0, desc2Pct: 0, desc3Pct: 0, ivaPct: 21, piibbPct: 0, pivaPct: 0 });
  assert.deepEqual(cuerpoCosto(7, "800" as unknown as number, { descuento_pct: "", iva_pct: null, tiene_iva: false }),
    { id_producto: 7, X: 800, descPct: 0, desc2Pct: 0, desc3Pct: 0, ivaPct: 0, piibbPct: 0, pivaPct: 0 }); // sin IVA: 0; descuento vacío: 0
  assert.deepEqual(cuerpoCosto(7, 1000, { descuento_pct: 10, iva_pct: 10.5, percepcion_pct: 3, retencion_pct: 1 }),
    { id_producto: 7, X: 1000, descPct: 10, desc2Pct: 0, desc3Pct: 0, ivaPct: 10.5, piibbPct: 3, pivaPct: 1 });
  // Nestlé: dos descuentos del proveedor y una promo ocasional (la cadena completa).
  assert.deepEqual(cuerpoCosto(7, 1000, { descuento_pct: 5, descuento_02_pct: 13, descuento_03_pct: 3, iva_pct: 21 }),
    { id_producto: 7, X: 1000, descPct: 5, desc2Pct: 13, desc3Pct: 3, ivaPct: 21, piibbPct: 0, pivaPct: 0 });
  // El Total Y que calcula el servidor con ese cuerpo: (1000 − 100) + 10,5% + 3% + 1% = 1030,5
  assert.equal(calcular({ X: 1000, descPct: 10, ivaPct: 10.5, piibbPct: 3, pivaPct: 1 }).total, 1030.5);
});
caso("recetas: porcentaje O cantidad del costo base del producto base (Lavandina 75 %, Lavavajillas 60 %, R2 = 0,025)", () => {
  const { costoReceta } = CC;
  assert.equal(costoReceta(657.6, { pct: 75 }), 493.2); // Lavandina x1 = 75 % del Cloro x1
  assert.equal(costoReceta(3272.73, { pct: 60 }), 1963.64); // Lavavajillas = 60 % del Detergente x1
  assert.equal(costoReceta(43394, { cantidad: 0.025 }), 1084.85); // Ciper R2
  assert.equal(costoReceta(43394, { pct: 75, cantidad: 0.025 }), 0); // excluyentes: ambos = inválido
  assert.equal(costoReceta(43394, {}), 0); // receta vacía: no inventa nada
  assert.equal(costoReceta(0, { pct: 75 }), 0); // sin costo base del producto base
  assert.equal(costoReceta(1000, { pct: 0 }), 0);
});
// Cliente falso mínimo (sin base de datos): select/eq/in/update encadenables sobre tablas en memoria.
type Fila = Record<string, unknown>;
function sbFalso(db: Record<string, Fila[]>) {
  const mk = (t: string) => {
    const q: Record<string, unknown> & { f: ((r: Fila) => boolean)[]; u: Fila | null; one: boolean } = { f: [], u: null, one: false };
    q.select = () => q;
    q.eq = (c: string, v: unknown) => { q.f.push((r) => r[c] == v); return q; };
    q.in = (c: string, vs: unknown[]) => { q.f.push((r) => vs.includes(r[c])); return q; };
    q.update = (v: Fila) => { q.u = v; return q; };
    q.maybeSingle = () => { q.one = true; return q; };
    q.single = q.maybeSingle;
    q.then = (res: (x: unknown) => unknown) => {
      const rows = (db[t] ?? []).filter((r) => q.f.every((fn) => fn(r)));
      if (q.u) { rows.forEach((r) => Object.assign(r, q.u)); return res({ data: null, error: null }); }
      return res({ data: q.one ? (rows[0] ?? null) : rows, error: null });
    };
    return q;
  };
  return { from: mk };
}
const dbProp: Record<string, Fila[]> = {
  productos: [
    { id_producto: 1, id_producto_padre: null, categoria: "ALIMENTOS", es_fraccion: false, cantidad_fraccion: 10, costo_base: 1000, iva_pct: 21, tiene_iva: true, descuento_pct: 0, percepcion_pct: 0, retencion_pct: 0, receta_id_producto: null },
    { id_producto: 2, id_producto_padre: 1, categoria: "ALIMENTOS", es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 2, costo_base: 999, iva_pct: 21, tiene_iva: true, descuento_pct: 0, percepcion_pct: 0, retencion_pct: 0, receta_id_producto: null },
    { id_producto: 3, id_producto_padre: null, categoria: "ARTÍCULOS", es_fraccion: false, cantidad_fraccion: null, costo_base: 1, iva_pct: 21, tiene_iva: true, descuento_pct: 0, percepcion_pct: 0, retencion_pct: 0, receta_id_producto: 1, receta_pct: 50, receta_cantidad: null },
  ],
  precios: [
    { id_producto: 2, costo_unitario: 1, precio_publico: 400, precio_reventa: 0, margen_publico: 0, margen_reventa: 0 },
    { id_producto: 3, costo_unitario: 1, precio_publico: 900, precio_reventa: 0, margen_publico: 0, margen_reventa: 0 },
  ],
  margenes_categoria: [],
};
const nProp = await RC.propagarDependientes(sbFalso(dbProp), 1, false);
// Cambiar la cantidad de un hijo: se propaga desde su padre.
dbProp.productos[1].cantidad_fraccion = 5; dbProp.productos[1].costo_base = 1;
const nHijo = await RC.propagarDependientes(sbFalso(dbProp), 2, false);
caso("propagar sin tocar precios: el hijo toma costo base del padre ÷ contenido × cantidad, la receta toma su %, y los precios cargados no cambian", () => {
  assert.equal(nProp, 2);
  const [padre, hijo, receta] = dbProp.productos, [ph, pr] = dbProp.precios;
  assert.equal(padre.costo_base, 1000); // el padre no se toca
  assert.equal(receta.costo_base, 500); // receta: 50 % del costo base del padre
  assert.equal(pr.costo_unitario, 605); // 500 + 21 %
  assert.equal(pr.precio_publico, 900); // precio cargado intacto
  assert.equal(pr.margen_publico, Math.round((900 - 605) / 605 * 10000) / 100); // margen guardado recalculado
  assert.equal(ph.precio_publico, 400);
  assert.equal(nHijo >= 1, true);
  assert.equal(hijo.costo_base, 500); // cantidad 2 → 5: 1000 / 10 × 5, recalculado desde el padre
  assert.equal(ph.costo_unitario, 605);
});
caso("precios de un dependiente: margen + envase solo en químicos fraccionados; reventa sin envase", () => {
  const e = { 877: 1047.86, 878: 363, 879: 307.34, 880: 308.55 };
  assert.equal(RC.preciosDe(1000, null, "QUÍMICOS", true, 1, e), null); // sin margen no toca precios
  const q = RC.preciosDe(1000, 35, "QUÍMICOS", true, 1, e);
  assert.equal(q.publico, R.aCentena(1000 * 1.35 + 363)); // 1713 → 1800
  assert.equal(q.reventa, R.precioReventaCentena(q.publico, "QUÍMICOS")); // reventa = 93 % del precio público (con envase)
  const a = RC.preciosDe(1000, 35, "ALIMENTOS", true, 1, e);
  assert.equal(a.publico, 1400); // sin envase
  assert.equal(RC.preciosDe(1000, 35, "QUÍMICOS", false, 1, e).publico, 1400); // un químico que no es fracción no suma envase
});
caso("costo de la bolsa desde la grilla: parte del costo limpio, aplica descuento solo si existe y deja el IVA para después (sin doble IVA)", () => {
  assert.equal(R.costoBolsaLimpio({ costo_base: 1000, costo_unitario: 1210, descuento_pct: 0 }), 1000); // 0% = 0, y no usa el Total Y
  assert.equal(R.costoBolsaLimpio({ costo_base: 1000, descuento_pct: 10 }), 900);
  assert.equal(R.costoBolsaLimpio({ costo_base: null, costo_unitario: 800, descuento_pct: "" }), 800); // sin costo_base: costo de la grilla, sin inventar descuento
  const r = R.presentacionFraccion(margQ, { costoBolsa: R.costoBolsaLimpio({ costo_base: 1000, descuento_pct: 0 }), contenidoBolsa: 10, n: 1, categoria: "QUÍMICOS", tipo: "litro", impuestos: imp });
  assert.equal(r.costo, 121); // 1000 × 1,21 ÷ 10: el IVA se suma una sola vez
});
caso("presentaciones: no se ofrece la igual al contenido de la bolsa (bidón de 5 L no ofrece 5 L)", () => {
  assert.deepEqual(R.opcionesPresentacion("QUÍMICOS", 5), [0.25, 0.5, 1]);
  assert.deepEqual(R.opcionesPresentacion("QUÍMICOS", 20), [0.25, 0.5, 1, 5]);
  assert.deepEqual(R.opcionesPresentacion("ALIMENTOS", 1), [3, 5]);
  assert.deepEqual(R.opcionesPresentacion("ALIMENTOS", NaN), [1, 3, 5]); // sin contenido cargado: todas
});
caso("químicos: envases verificados por id (250cc 879, 500cc 880, 1L 878, 5L 877)", () => {
  assert.deepEqual(R.ENVASE_QUIMICO, { 0.25: 879, 0.5: 880, 1: 878, 5: 877 });
  assert.deepEqual([...R.IDS_ENVASES].sort(), [877, 878, 879, 880]);
});
caso("químicos: el envase se suma al final del precio, sin margen extra y sin tocar el costo del hijo", () => {
  const sin = R.presentacionFraccion(margQ, { costoBolsa: 1000, contenidoBolsa: 20, n: 1, categoria: "QUÍMICOS", tipo: "litros", impuestos: imp });
  const con = R.presentacionFraccion(margQ, { costoBolsa: 1000, contenidoBolsa: 20, n: 1, categoria: "QUÍMICOS", tipo: "litros", impuestos: imp, envases });
  assert.equal(con.costo, sin.costo); // el envase no entra en el costo
  assert.equal(sin.envase, 0);
  assert.equal(con.envase, 363);
  // Un solo redondeo: costo × (1 + margen) + Total Y del envase, y recién ahí a la centena (el precio sin envase no se redondea antes).
  assert.equal(con.precio, R.aCentena(con.costo * 1.55 + 363));
  assert.equal(con.precio % 100, 0);
  assert.ok(con.precio <= sin.precio + 363 + 100);
  assert.equal(R.aCentena(1810 + 363), 2200); // y no 1810 → 1900 → +363 → 2300
});
caso("químicos: la reventa es el 93 % del precio público (con envase), a la centena", () => {
  const sin = R.presentacionFraccion(margQ, { costoBolsa: 1000, contenidoBolsa: 20, n: 1, categoria: "QUÍMICOS", tipo: "litros", impuestos: imp });
  const con = R.presentacionFraccion(margQ, { costoBolsa: 1000, contenidoBolsa: 20, n: 1, categoria: "QUÍMICOS", tipo: "litros", impuestos: imp, envases });
  assert.ok(con.precio > sin.precio); // el envase sí suma al precio público
  assert.equal(con.reventa, R.precioReventaCentena(con.precio, "QUÍMICOS")); // la reventa es el 93 % del precio público (que ya incluye el envase)
  assert.ok(con.reventa >= sin.reventa); // y por eso es mayor o igual que la del precio sin envase
  assert.equal(con.reventa % 100, 0);
  // categoría sin envase: la reventa no cambia
  const al = R.presentacionFraccion([{ categoria: "ALIMENTOS", presentacion: "x1", margen: 80 }], { costoBolsa: 1000, contenidoBolsa: 10, n: 1, categoria: "ALIMENTOS", tipo: "kg", impuestos: imp, envases });
  assert.equal(al.envase, 0);
  assert.equal(al.reventa, R.precioReventaCentena(al.precio, "ALIMENTOS")); // todas las categorías: reventa a la centena como el servidor
  assert.equal(al.reventa % 100, 0);
});
caso("redondeo a la centena: hacia arriba, y un múltiplo exacto no sube", () => {
  assert.deepEqual([R.aCentena(2000), R.aCentena(2000.01), R.aCentena(2363), R.aCentena(2399.99)], [2000, 2100, 2400, 2400]);
});
caso("químicos: sin dato de envase o categoría que no es químicos no suma nada", () => {
  assert.equal(R.envaseDe("QUÍMICOS", 0.5, {}), 0);
  assert.equal(R.envaseDe("ALIMENTOS", 1, envases), 0);
  assert.equal(R.envaseDe("QUÍMICOS", 0, envases), 0);
});
caso("envase: 5 L lleva el bidón; todas las demás presentaciones la botella más cara de 250 cc / 500 cc / 1 L", () => {
  assert.equal(R.envaseDe("QUÍMICOS", 5, envases), 1047.86); // bidón (877)
  for (const n of [0.25, 0.5, 1, 0.125, 0.0625, 0.05, 3]) assert.equal(R.envaseDe("QUÍMICOS", n, envases), 363); // el mayor de 307,34 / 308,55 / 363,00
  assert.equal(R.envaseDe("QUÍMICOS", 0.25, { 879: 307.34, 880: 308.55, 878: 308.55 }), 308.55); // sin centavos de diferencia, el mayor
  assert.equal(R.envaseDe("QUÍMICOS", 5, { 878: 363 }), 0); // sin dato del bidón no inventa nada
  assert.deepEqual([...R.ENVASES_BOTELLA].sort(), [878, 879, 880]);
  assert.equal(R.ENVASE_BIDON, 877);
});
caso("rótulos y nombre del hijo: químicos en cm³/L; el resto xN", () => {
  assert.equal(R.etiquetaPresentacion("QUÍMICOS", 0.25), "250 cm³");
  assert.equal(R.nombreHijo("Detergente", "QUÍMICOS", 0.5, "litros"), "Detergente — 500 cm³");
  assert.equal(R.nombreHijo("Alimento", "ALIMENTOS", 3, "kg"), "Alimento — x3 kg");
});

console.log(fallos === 0 ? `${ok}/${ok} casos OK` : `${fallos} caso(s) fallaron`);
process.exit(fallos === 0 ? 0 : 1);
