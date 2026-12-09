// Cuadre de un comprobante de compra, compartido por la pantalla y las rutas.
//
// Regla del descuento:
// - El subtotal ya viene neto de los descuentos de los renglones (se compara contra la suma de importes).
// - "Descuento" es el descuento TOTAL del comprobante. Vacío (null) = se muestra la suma de los renglones.
// - En el cuadre sólo se resta el descuento general = escrito − descuentos de renglones (nunca menor a 0),
//   así lo que ya está en los renglones no se resta dos veces.
// - Subtotal − descuento general + IVA + percepciones = total. Las retenciones no suman.
// - Bonificaciones (Dto ≥ 90%): a veces el subtotal del papel las trae adentro y a veces las deja afuera
//   (verificado en producción: Balros las incluye; Dab S.R.L. y Conecar no). El cuadre acepta las dos
//   lecturas y avisa cuál usó, en vez de marcar NO CUADRA por el residuo (803: $6,36 + $5,49 = $11,85).

type RenglonDto = { cantidad: number; precio_unitario: number; descuento_pct: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export const descuentoRenglones = (items: RenglonDto[]) =>
  r2(items.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio_unitario) * Number(i.descuento_pct) / 100, 0));

export const descuentoGeneral = (escrito: number | null | undefined, enRenglones: number) =>
  escrito == null ? 0 : Math.max(0, r2(Number(escrito) - enRenglones));

export const totalCuadre = (c: { subtotal: number; descuentoGeneral: number; iva: number; percepciones: number }) =>
  r2(c.subtotal - c.descuentoGeneral + c.iva + c.percepciones);

// Bonificación: renglón con Dto ≥ 90% (mismo umbral que DTO_SIN_COSTO en lib/costo-renglon.ts).
// Acepta las dos formas de renglón que conviven (pantalla: importe/dto; base y scripts: importe_total/descuento_pct).
export const DTO_BONIFICACION = 90;
export type ItemCuadre = { importe?: unknown; importe_total?: unknown; dto?: unknown; descuento_pct?: unknown };

export const esBonificacion = (dtoPct: unknown) => (Number(dtoPct) || 0) >= DTO_BONIFICACION;

export function cuadreItems(items: ItemCuadre[], subtotal: number, tol = 1) {
  const sub = Number(subtotal) || 0;
  const importeDe = (i: ItemCuadre) => Number(i.importe ?? i.importe_total) || 0;
  const suma = r2(items.reduce((a, i) => a + importeDe(i), 0));
  const bonificaciones = r2(items.reduce((a, i) => a + (esBonificacion(i.dto ?? i.descuento_pct) ? importeDe(i) : 0), 0));
  const sumaSinBonificaciones = r2(suma - bonificaciones);
  const okDirecto = Math.abs(suma - sub) <= tol;
  const okSinBonificaciones = bonificaciones > 0 && Math.abs(sumaSinBonificaciones - sub) <= tol;
  return {
    suma,
    bonificaciones,
    sumaSinBonificaciones,
    ok: okDirecto || okSinBonificaciones,
    // true cuando sólo cuadra si las bonificaciones quedan fuera del subtotal (hay que avisarlo).
    excluyeBonificaciones: !okDirecto && okSinBonificaciones,
  };
}

// Importes escritos a mano: acepta "1234.5", "1234,5" y "1.234,50". Vacío = 0; texto inválido = NaN.
export function leerImporte(v: string): number {
  const t = v.trim().replace(/\s|\$/g, "");
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}
