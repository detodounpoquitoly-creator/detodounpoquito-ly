// Cálculo ÚNICO de costos e importes. Ly (19/11): todas las vistas usan ESTA función.
// Base X = SIN descuento, SIN IVA, SIN P.IIBB, SIN P.IVA.
// ImpDesc = X·D% · ImpIva = X·I% · ImpIIBB = X·IB% · ImpPiva = X·PI%
// Total Y = X − ImpDesc + ImpIva + ImpIIBB + ImpPiva
// Precios = redondeo hacia la centena superior de Y·(1 + margen%).

export type BaseCalculo = {
  X: number;        // costo base, sin impuestos ni descuentos
  descPct: number;  // D%
  ivaPct: number;   // I% (default 21)
  piibbPct: number; // IB%
  pivaPct: number;  // PI%
};

export type ResultadoCalculo = {
  impDesc: number; impIva: number; impIIBB: number; impPiva: number; total: number;
};

export const IVA_DEFAULT = 21;

// IVA % único del producto: iva_pct manda; tiene_iva es solo un dato derivado (se usa únicamente si iva_pct falta).
export function ivaDeProducto(p: { iva_pct?: unknown; tiene_iva?: boolean | null }): number {
  if (p.iva_pct != null && p.iva_pct !== "") return Number(p.iva_pct) || 0;
  return p.tiene_iva ? IVA_DEFAULT : 0;
}
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function calcular(base: BaseCalculo): ResultadoCalculo {
  const X = Number(base.X) || 0;
  const impDesc = r2(X * (Number(base.descPct) || 0) / 100);
  const impIva = r2(X * (Number(base.ivaPct) || 0) / 100);
  const impIIBB = r2(X * (Number(base.piibbPct) || 0) / 100);
  const impPiva = r2(X * (Number(base.pivaPct) || 0) / 100);
  return { impDesc, impIva, impIIBB, impPiva, total: r2(X - impDesc + impIva + impIIBB + impPiva) };
}

// Total Y que se guarda en precios.costo_unitario en las altas nuevas (criterio b, igual que importar-lista).
// Sin costo base (> 0) no se calcula nada: devuelve `sinBase` (el valor ya informado). 0% de descuento = 0.
export function totalYAlta(p: { costo_base?: unknown; descuento_pct?: unknown; iva_pct?: unknown; tiene_iva?: boolean | null; percepcion_pct?: unknown; retencion_pct?: unknown }, sinBase = 0): number {
  const X = Number(p.costo_base) || 0;
  if (!(X > 0)) return Number(sinBase) || 0;
  return calcular({ X, descPct: Number(p.descuento_pct) || 0, ivaPct: ivaDeProducto(p), piibbPct: Number(p.percepcion_pct) || 0, pivaPct: Number(p.retencion_pct) || 0 }).total;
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
export function costosHijo(padre: { costo_base?: unknown; descuento_pct?: unknown; iva_pct?: unknown; tiene_iva?: boolean | null; percepcion_pct?: unknown; retencion_pct?: unknown },
  contenido: unknown, n: unknown): { costo_base: number; total: number } {
  const c = Number(contenido), q = Number(n), X = Number(padre.costo_base) || 0;
  const costo_base = c > 0 && q > 0 && X > 0 ? r2((X / c) * q) : 0;
  const total = calcular({ X: costo_base, descPct: Number(padre.descuento_pct) || 0, ivaPct: ivaDeProducto(padre),
    piibbPct: Number(padre.percepcion_pct) || 0, pivaPct: Number(padre.retencion_pct) || 0 }).total;
  return { costo_base, total };
}

// 830 -> 900 · 940 -> 1000 (Ly)
export function precioConMargen(total: number, margenPct: number): number {
  const v = Number(total) * (1 + (Number(margenPct) || 0) / 100);
  return Math.ceil((v - 0.000001) / 100) * 100;
}
