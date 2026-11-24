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

// 830 -> 900 · 940 -> 1000 (Ly)
export function precioConMargen(total: number, margenPct: number): number {
  const v = Number(total) * (1 + (Number(margenPct) || 0) / 100);
  return Math.ceil((v - 0.000001) / 100) * 100;
}
