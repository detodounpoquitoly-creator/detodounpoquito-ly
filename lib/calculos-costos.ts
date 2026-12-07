// Cálculo ÚNICO de costos e importes. Ly (19/11, 07/12): todas las vistas usan ESTA función.
// Base X = SIN descuento, SIN IVA, SIN P.IIBB, SIN P.IVA.
// Cadena (regla de la factura de Nestlé, 07/12/2026):
//   COSTO-01 = X
//   ImpDesc-01 = X·D1%   ImpDesc-02 = X·D2%          (los dos sobre COSTO-01)
//   COSTO-02 = X − ImpDesc-01 − ImpDesc-02
//   ImpDesc-03 = COSTO-02·D3%                        (en cascada, promo ocasional)
//   COSTO-03 = COSTO-02 − ImpDesc-03
//   ImpIva = COSTO-03·I%   ImpIIBB = COSTO-03·IB%   ImpPiva = COSTO-03·PI%
//   Total Y = COSTO-03 + ImpIva + ImpIIBB + ImpPiva
// Precios = redondeo hacia la centena superior de Y·(1 + margen%).

export type BaseCalculo = {
  X: number;        // costo base, sin impuestos ni descuentos
  descPct: number;  // D1%
  ivaPct: number;   // I% (default 21)
  piibbPct: number; // IB%
  pivaPct: number;  // PI%
  desc2Pct?: number; // D2% (sobre X)
  desc3Pct?: number; // D3% (sobre COSTO-02)
};

export type ResultadoCalculo = {
  impDesc: number; impIva: number; impIIBB: number; impPiva: number; total: number;
  // Cadena completa, para la Tabla de Comparaciones.
  costo01: number; desc01: number; desc02: number; costo02: number;
  desc03: number; costo03: number; iva: number; piibb: number; piva: number;
};

export const IVA_DEFAULT = 21;

// IVA % único del producto: iva_pct manda; tiene_iva es solo un dato derivado (se usa únicamente si iva_pct falta).
export function ivaDeProducto(p: { iva_pct?: unknown; tiene_iva?: boolean | null }): number {
  if (p.iva_pct != null && p.iva_pct !== "") return Number(p.iva_pct) || 0;
  return p.tiene_iva ? IVA_DEFAULT : 0;
}
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function calcular(base: BaseCalculo): ResultadoCalculo {
  const costo01 = Number(base.X) || 0;
  const desc01 = r2(costo01 * (Number(base.descPct) || 0) / 100);
  const desc02 = r2(costo01 * (Number(base.desc2Pct) || 0) / 100);
  const costo02 = r2(costo01 - desc01 - desc02);
  const desc03 = r2(costo02 * (Number(base.desc3Pct) || 0) / 100);
  const costo03 = r2(costo02 - desc03);
  const iva = r2(costo03 * (Number(base.ivaPct) || 0) / 100);
  const piibb = r2(costo03 * (Number(base.piibbPct) || 0) / 100);
  const piva = r2(costo03 * (Number(base.pivaPct) || 0) / 100);
  return {
    impDesc: r2(desc01 + desc02 + desc03), impIva: iva, impIIBB: piibb, impPiva: piva,
    total: r2(costo03 + iva + piibb + piva),
    costo01, desc01, desc02, costo02, desc03, costo03, iva, piibb, piva,
  };
}

// Total Y que se guarda en precios.costo_unitario en las altas nuevas (criterio b, igual que importar-lista).
// Sin costo base (> 0) no se calcula nada: devuelve `sinBase` (el valor ya informado). 0% de descuento = 0.
export function totalYAlta(p: { costo_base?: unknown; descuento_pct?: unknown; descuento_02_pct?: unknown; descuento_03_pct?: unknown; iva_pct?: unknown; tiene_iva?: boolean | null; percepcion_pct?: unknown; retencion_pct?: unknown }, sinBase = 0): number {
  const X = Number(p.costo_base) || 0;
  if (!(X > 0)) return Number(sinBase) || 0;
  return calcular({ X, descPct: Number(p.descuento_pct) || 0, desc2Pct: Number(p.descuento_02_pct) || 0, desc3Pct: Number(p.descuento_03_pct) || 0,
    ivaPct: ivaDeProducto(p), piibbPct: Number(p.percepcion_pct) || 0, pivaPct: Number(p.retencion_pct) || 0 }).total;
}

// Receta: costo base de un producto que depende del costo base de otro, por un porcentaje (75 = 75 %) O por una cantidad (excluyentes).
// Sin costo base del producto base, o con receta vacía o inválida, no se inventa nada: devuelve 0.
export function costoReceta(costoBaseBase: unknown, receta: { pct?: unknown; cantidad?: unknown }): number {
  const X = Number(costoBaseBase) || 0;
  const pct = receta.pct == null ? null : Number(receta.pct), cant = receta.cantidad == null ? null : Number(receta.cantidad);
  if (!(X > 0) || (pct != null && cant != null)) return 0;
  const k = pct != null ? pct / 100 : cant;
  return k != null && k > 0 ? r2(X * k) : 0;
}

// Hijo fraccionado: MISMA definición que el padre. costo_base = costo limpio del padre / contenido × n (sin descuento, IVA ni
// percepciones) y Total Y = calcular() sobre ese costo base con las condiciones heredadas del padre.
export function costosHijo(padre: { costo_base?: unknown; descuento_pct?: unknown; descuento_02_pct?: unknown; descuento_03_pct?: unknown; iva_pct?: unknown; tiene_iva?: boolean | null; percepcion_pct?: unknown; retencion_pct?: unknown },
  contenido: unknown, n: unknown): { costo_base: number; total: number } {
  const c = Number(contenido), q = Number(n), X = Number(padre.costo_base) || 0;
  const costo_base = c > 0 && q > 0 && X > 0 ? r2((X / c) * q) : 0;
  const total = calcular({ X: costo_base, descPct: Number(padre.descuento_pct) || 0, desc2Pct: Number(padre.descuento_02_pct) || 0, desc3Pct: Number(padre.descuento_03_pct) || 0,
    ivaPct: ivaDeProducto(padre), piibbPct: Number(padre.percepcion_pct) || 0, pivaPct: Number(padre.retencion_pct) || 0 }).total;
  return { costo_base, total };
}

// 830 -> 900 · 940 -> 1000 (Ly)
export function precioConMargen(total: number, margenPct: number): number {
  const v = Number(total) * (1 + (Number(margenPct) || 0) / 100);
  return Math.ceil((v - 0.000001) / 100) * 100;
}
