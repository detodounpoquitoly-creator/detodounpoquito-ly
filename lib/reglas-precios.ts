// Reglas de precios compartidas por la pantalla de productos (app/panel/productos), el alta de productos y el
// importador de listas (lib/scripts/importar-lista.ts). Los márgenes salen de la tabla margenes_categoria.
// Fórmula de la planilla Prod (Drive "Comprobantes Recibidos/Prod", hoja Cod):
//   precio = ceil(costo neto con descuento × (1 + IVA + percepción + retención) × (1 + margen) / 100) × 100
// El costo que se guarda en precios.costo_unitario es el neto de la factura (sin IVA); el margen va sobre el costo
// con impuestos. La función registrar_compra de la base usa la misma fórmula.

export type MargenCategoria = { categoria: string; presentacion: string; margen: number };
export type Impuestos = { tiene_iva: boolean; iva_pct?: number | null; percepcion_pct?: number | null; retencion_pct?: number | null };

export const IVA_PCT = 21;
// Alícuotas válidas cuando el IVA es Sí (con No vale 0).
export const ALICUOTAS_IVA = [10.5, 21, 27] as const;
// IVA % de un producto: iva_pct si viene informado; si no, 21 con tiene_iva y 0 sin IVA.
export const ivaPctDe = (p: Impuestos) => (p.iva_pct != null ? Number(p.iva_pct) : p.tiene_iva ? IVA_PCT : 0);

// Reventa como % del precio público: 87% en ARTÍCULOS y 93% en el resto (como la planilla).
export const PCT_REVENTA = 93;
export const pctReventa = (categoria: string | null | undefined) => (norm(categoria).replace(/s$/, "") === "articulo" ? 87 : PCT_REVENTA);

// Ignora tildes y mayúsculas ("ARTÍCULOS" en productos vs "ARTICULOS" en margenes_categoria).
export const norm = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Margen sugerido según categoría. Fraccionado: primero la fila "x1"/"x3"/"x5" según la cantidad de la fracción,
// después la de su tipo (kg, 250 cc…). Entero: la fila con presentación "No".
// Texto de la fila de margenes_categoria de un químico según su cantidad en litros.
// Redondeo hacia arriba a la centena (con 6 decimales de tolerancia, como precioPublico).
export const aCentena = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e6 / 100) * 100;
export const presentacionQuimico = (litros: number) => (litros < 1 ? `${Math.round(litros * 1000)} cc` : litros === 1 ? "1 litro" : `${litros} litros`);
export const esQuimico = (categoria: string | null | undefined) => norm(categoria).replace(/s$/, "") === "quimico";

// Envase de cada presentación de químicos (productos.id_producto, es_insumo). Verificado en lectura el 24/11/2026:
// 879 Botella X250Cc · 880 Botella X500Cc · 878 Botella X1Lt · 877 Bidon X5Lt. Las tapas no se suman (sin costo cargado).
export const ENVASE_QUIMICO: Record<number, number> = { 0.25: 879, 0.5: 880, 1: 878, 5: 877 };
export const IDS_ENVASES = Object.values(ENVASE_QUIMICO);
// Costo del envase para una presentación: su Total Y actual (precios.costo_unitario, con su propio IVA), sin margen. 0 si no aplica o no hay dato.
// Regla de Ly (25/11): la presentación de 5 L lleva el bidón (877); TODAS las demás presentaciones de químicos llevan botella,
// y se toma la más cara de las tres (250 cc, 500 cc, 1 L = ids 879, 880, 878). La tapa no se suma: la botella ya la incluye.
export const ENVASE_BIDON = 877;
export const ENVASES_BOTELLA = [878, 879, 880];
export const envaseDe = (categoria: string | null | undefined, n: number, envases?: Record<number, number> | null) => {
  if (!esQuimico(categoria) || !(n > 0)) return 0;
  const costo = (id: number) => Math.max(0, Number(envases?.[id]) || 0);
  return n === 5 ? costo(ENVASE_BIDON) : Math.max(...ENVASES_BOTELLA.map(costo));
};
// Rótulo y nombre del hijo: químicos "250 cm³ / 500 cm³ / 1 L / 5 L"; el resto "xN".
const ROTULO_QUIMICO: Record<number, string> = { 0.25: "250 cm³", 0.5: "500 cm³", 1: "1 L", 5: "5 L" };
export const etiquetaPresentacion = (categoria: string | null | undefined, n: number) => (esQuimico(categoria) ? (ROTULO_QUIMICO[n] ?? `x${n}`) : `x${n}`);
export const nombreHijo = (nombre: string, categoria: string | null | undefined, n: number, tipo: string | null | undefined) =>
  `${nombre.trim()} — ${esQuimico(categoria) ? etiquetaPresentacion(categoria, n) : `x${n}${tipo ? " " + tipo : ""}`}`;

export function margenSugerido(margenes: MargenCategoria[], p: { categoria: string; es_fraccion: boolean; tipo_fraccion: string | null; cantidad_fraccion?: number | null }) {
  const cat = norm(p.categoria).replace(/s$/, "");
  const rows = margenes.filter((m) => norm(m.categoria).replace(/s$/, "") === cat);
  const pres = p.es_fraccion
    ? (p.cantidad_fraccion ? rows.find((m) => norm(m.presentacion) === `x${Number(p.cantidad_fraccion)}`) : undefined)
      // Químicos: la cantidad está en litros (0,25 / 0,5 / 1 / 5) y las filas se llaman "250 cc", "500 cc", "1 litro", "5 litros".
      ?? (cat === "quimico" && p.cantidad_fraccion ? rows.find((m) => norm(m.presentacion) === presentacionQuimico(Number(p.cantidad_fraccion))) : undefined)
      ?? rows.find((m) => norm(m.presentacion) === norm(p.tipo_fraccion))
    : rows.find((m) => m.presentacion === "No");
  return pres ? Number(pres.margen) : null;
}

// Costo sobre el que se aplica el margen: neto × (1 + IVA + percepción + retención).
export const costoConImpuestos = (costo: number, p: Impuestos) =>
  Math.round(costo * (1 + (ivaPctDe(p) + Number(p.percepcion_pct ?? 0) + Number(p.retencion_pct ?? 0)) / 100) * 100) / 100;
// Inversa: costo neto (sin IVA) a partir del costo con IVA + percepción + retención.
export const costoSinImpuestos = (conImpuestos: number, p: Impuestos) =>
  Math.round(conImpuestos / (1 + (ivaPctDe(p) + Number(p.percepcion_pct ?? 0) + Number(p.retencion_pct ?? 0)) / 100) * 100) / 100;

// Precio público = costo con impuestos × (1 + margen/100), redondeado hacia arriba a la centena.
// Se redondea a 6 decimales antes del ceil: sin eso, 3000 × 1,10 = 3300,0000000000005 (coma flotante) subía a 3400.
export const precioPublico = (costoBase: number, margen: number) => Math.ceil(Math.round(costoBase * (1 + margen / 100) * 1e6) / 1e6 / 100) * 100;

export const precioReventa = (publico: number, pct = PCT_REVENTA) => (publico > 0 ? Math.round((publico * pct) / 100) : 0);

// Margen que se guarda en precios: (precio − costo con impuestos) / costo con impuestos × 100.
export const margenDe = (precio: number, costoBase: number) => (costoBase > 0 ? ((precio - costoBase) / costoBase) * 100 : 0);

// Costo neto con el descuento del proveedor.
export const costoConDescuento = (lista: number, descPct: number) => Math.round(lista * (1 - descPct / 100) * 100) / 100;
// Costo de la bolsa para calcular presentaciones desde un producto: parte del costo LIMPIO (costo_base; sin costo_base, el costo de la
// grilla, que todavía no tiene IVA ni percepciones), le aplica el descuento si existe (0% = 0) y deja los impuestos para presentacionFraccion.
export const costoBolsaLimpio = (p: { costo_base?: number | string | null; costo_unitario?: number | null; descuento_pct?: number | string | null }) => {
  const x = Number(p.costo_base) > 0 ? Number(p.costo_base) : Number(p.costo_unitario) || 0;
  return costoConDescuento(x, Number(p.descuento_pct) || 0);
};

// Precio sugerido por la regla (margen de la categoría sobre el costo con impuestos). Solo las fracciones hijas
// (id_producto_padre) usan los márgenes de fracción; un producto entero usa la fila "No".
export type ProductoPrecio = Impuestos & {
  categoria: string; tipo_fraccion: string | null; cantidad_fraccion?: number | null; id_producto_padre?: number | null;
  costo_unitario: number; precio_publico: number;
};
export function precioSugerido(margenes: MargenCategoria[], p: ProductoPrecio): number | null {
  if (!(p.costo_unitario > 0)) return null;
  const m = margenSugerido(margenes, { categoria: p.categoria, es_fraccion: !!p.id_producto_padre, tipo_fraccion: p.tipo_fraccion, cantidad_fraccion: p.cantidad_fraccion });
  return m == null ? null : precioPublico(costoConImpuestos(p.costo_unitario, p), m);
}

// Precio a revisar: con precio cargado y por debajo del costo con impuestos o más de 5% abajo del sugerido
// (típico después de que sube el costo por una factura o una lista del proveedor).
export const TOLERANCIA_SUGERIDO = 0.05;
export function precioARevisar(margenes: MargenCategoria[], p: ProductoPrecio) {
  if (!(p.precio_publico > 0) || !(p.costo_unitario > 0)) return false;
  if (p.precio_publico <= costoConImpuestos(p.costo_unitario, p)) return true;
  const s = precioSugerido(margenes, p);
  return s != null && p.precio_publico < s * (1 - TOLERANCIA_SUGERIDO);
}

// Costo vs lista: los costos salen de comprobantes, listas y carga manual; cualquier diferencia con el último
// precio de lista guardado (historial_costos_producto, tipo_fuente 'lista') se avisa para controlarla. Menos de 0,1%
// es redondeo (descuentos e IVA calculados con centavos), no un cambio de precio.
export const TOLERANCIA_LISTA = 0.001;
// Misma cifra con y sin IVA (×1,21 o ÷1,21): es un tema de base de la lista, no un cambio de precio.
export const esDiferenciaIVA = (a: number, b: number) => {
  if (!(a > 0 && b > 0)) return false;
  const r = a / b;
  return Math.abs(r - 1 - IVA_PCT / 100) < 0.005 || Math.abs(r - 1 / (1 + IVA_PCT / 100)) < 0.005;
};
export const difiereDeLista = (costo: number, lista: number | null | undefined) =>
  lista != null && lista > 0 && costo > 0 && Math.abs(costo - lista) / lista >= TOLERANCIA_LISTA && !esDiferenciaIVA(costo, lista);

// Presentación x<n> de una fracción: costo = costo de la bolsa ÷ contenido × n; precio con el margen de fracción
// de la categoría (fila x<n>, o la de su tipo). Sin contenido, costo o margen cargado, devuelve 0.
// ATENCIÓN: `costoBolsa` es el costo NETO (X); el precio suma impuestos. La regla de Ly para los hijos usa el
// Total del padre ya con impuestos → ver `costoFraccion` + `precioFraccion`.
export function presentacionFraccion(margenes: MargenCategoria[], p: {
  costoBolsa: number; contenidoBolsa: number | null | undefined; n: number; categoria: string; tipo: string | null; impuestos: Impuestos;
  envases?: Record<number, number> | null; // id de envase → Total Y actual; solo químicos
}) {
  const ok = Number(p.contenidoBolsa) > 0 && p.costoBolsa > 0 && p.n > 0;
  // costoBolsa es el neto con descuento; el costo de la presentación sale del TOTAL Y de la bolsa (con IVA y percepciones),
  // igual que en el servidor (/api/stock/nuevo, modo fracción): hijo = Y del padre / contenido × n.
  const costo = ok ? costoFraccion(costoConImpuestos(p.costoBolsa, p.impuestos), p.contenidoBolsa, p.n) : 0;
  const m = ok && p.categoria ? margenSugerido(margenes, { categoria: p.categoria, es_fraccion: true, tipo_fraccion: p.tipo, cantidad_fraccion: p.n }) : null;
  // El envase se suma al final del precio (su Total Y, sin margen extra); el costo del hijo no lo incluye.
  const envase = envaseDe(p.categoria, p.n, p.envases);
  const precioSinEnvase = m != null ? precioPublico(costo, m) : 0;
  // Un solo redondeo a la centena, y solo del precio público: costo × (1 + margen) + envase, sin redondear antes.
  const precio = m != null ? (envase > 0 ? aCentena(costo * (1 + m / 100) + envase) : precioSinEnvase) : 0;
  // La reventa NO suma el envase: se calcula solo sobre el precio SIN envase, redondeada a la centena igual que en el servidor.
  const reventa = precioReventaCentena(precioSinEnvase, p.categoria);
  return { n: p.n, costo, envase, precio, reventa };
}

// Regla de Ly (20/11): el costo de una fracción sale del TOTAL del padre (ya con impuestos), no del X.
//   hijo = Total del padre / contenido del padre × fracción
// El precio usa el margen de fracción de `margenes_categoria` (x1/x3/x5 o el tipo) y el redondeo a centena.
export const costoFraccion = (totalPadre: number, contenido: number | null | undefined, n: number) =>
  Number(contenido) > 0 && Number(totalPadre) > 0 && Number(n) > 0
    ? Math.round((Number(totalPadre) / Number(contenido)) * Number(n) * 100) / 100
    : 0;

export function precioFraccion(margenes: MargenCategoria[], p: {
  totalPadre: number; contenido: number | null | undefined; n: number; categoria: string; tipo: string | null;
}) {
  const costo = costoFraccion(p.totalPadre, p.contenido, p.n);
  const m = costo > 0 ? margenSugerido(margenes, { categoria: p.categoria, es_fraccion: true, tipo_fraccion: p.tipo, cantidad_fraccion: p.n }) : null;
  const precio = m != null ? precioPublico(costo, m) : 0;
  return { n: p.n, costo, precio, reventa: precio > 0 ? precioReventaCentena(precio, p.categoria) : 0 };
}

// Reventa = % del público (87% artículos, 93% resto) con el mismo redondeo a centena que el público.
export const precioReventaCentena = (publico: number, categoria: string | null | undefined) =>
  publico > 0 ? Math.ceil((publico * pctReventa(categoria) / 100 - 0.000001) / 100) * 100 : 0;

// Presentaciones (fraccionados) por categoría. Químicos: en litros (0,25 y 0,5 = 250 y 500 cc). Artículos y Alimentos: 1, 3 y 5.
const OPCIONES_PRESENTACION: Record<string, number[]> = {
  "QUÍMICOS": [0.25, 0.5, 1, 5],
  "ARTÍCULOS": [1, 3, 5],
  "ALIMENTOS": [1, 3, 5],
};
// Excluye la opción igual a la cantidad base del producto (si la cantidad es 1, no se ofrece x1).
export function opcionesPresentacion(categoria: string | null | undefined, cantidadBase: number | null | undefined): number[] {
  const base = OPCIONES_PRESENTACION[String(categoria ?? "").trim().toUpperCase()] ?? [1, 3, 5];
  const cant = Number(cantidadBase);
  return base.filter((n) => !(cant > 0 && n === cant));
}
