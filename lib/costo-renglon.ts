// Costo X de un renglón de compra: el costo SIN descuento, sin IVA, sin percepciones.
//
// Ly (06/12): la comparación de la pantalla y la aplicación del costo usan X, igual que la
// TABLA DE COMPARACIONES. Regla única:
//
//   D = Dto % impreso en el renglón. Si viene 0 pero el importe es menor que cantidad × precio,
//       se deriva del importe: 1 − importe_total / (cantidad × precio_unitario).
//   X = importe_total ÷ (1 − D/100) ÷ cantidad ÷ factor_unidad
//
// Da el bruto correcto con las dos convenciones que trae el papel (verificado en producción):
//   - La Red imprime el precio YA con el descuento (importe = cantidad × precio):
//     17.853,14 ÷ 0,92 ÷ 3 = 6.468,53.
//   - Nestlé/Vigil/Urquiza/Iriarte imprimen el precio bruto (importe = cantidad × precio × (1 − D)):
//     150 ÷ 0,75 ÷ 2 = 100.
// Con D = 0 queda igual que antes (precio / factor).
// D ≥ 90 (bonificaciones, 99,98%) no tiene X: el renglón nunca pisa un costo.
//
// Espejo exacto de costo_x_renglon(...) / descuento_renglon(...) en la base
// (migración 20261206_costo_x_renglon.sql). No reimplementar distinto.

export type RenglonConCosto = {
  cantidad?: number | string | null;
  precio_unitario?: number | string | null;
  importe_total?: number | string | null;
  descuento_pct?: number | string | null;
  factor_unidad?: number | string | null;
};

export const DTO_SIN_COSTO = 90;

// D% que se usa para llevar el renglón a X. Se respeta el Dto impreso; si no vino, se deriva del importe.
// Devuelve el D tal cual (aunque sea enorme): costoXDeRenglon decide si sirve o no.
export function descuentoDeRenglon(r: RenglonConCosto): number {
  const cant = Number(r.cantidad) || 0;
  const precio = Number(r.precio_unitario) || 0;
  const imp = Number(r.importe_total) || 0;
  const impreso = Number(r.descuento_pct) || 0;
  if (impreso > 0.01) return Math.round(impreso * 100) / 100;
  if (cant > 0 && precio > 0) {
    const derivado = (1 - imp / (precio * cant)) * 100;
    if (derivado >= 0.01) return Math.round(derivado * 100) / 100;
  }
  return 0;
}

// X por unidad de stock. 0 = el renglón no tiene costo comparable (sin precio, bonificación, etc.).
export function costoXDeRenglon(r: RenglonConCosto): number {
  const cant = Number(r.cantidad) || 0;
  const imp = Number(r.importe_total) || 0;
  const factor = Number(r.factor_unidad) || 1;
  if (!(cant > 0) || !(imp > 0) || !(factor > 0)) return 0;
  const d = descuentoDeRenglon(r);
  if (d >= DTO_SIN_COSTO) return 0;
  return Math.round((imp / (1 - d / 100) / cant / factor) * 100) / 100;
}
