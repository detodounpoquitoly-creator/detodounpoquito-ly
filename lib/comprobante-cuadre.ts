// Cuadre de un comprobante de compra, compartido por la pantalla y las rutas.
//
// Regla del descuento:
// - El subtotal ya viene neto de los descuentos de los renglones (se compara contra la suma de importes).
// - "Descuento" es el descuento TOTAL del comprobante. Vacío (null) = se muestra la suma de los renglones.
// - En el cuadre sólo se resta el descuento general = escrito − descuentos de renglones (nunca menor a 0),
//   así lo que ya está en los renglones no se resta dos veces.
// - Subtotal − descuento general + IVA + percepciones = total. Las retenciones no suman.

type RenglonDto = { cantidad: number; precio_unitario: number; descuento_pct: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export const descuentoRenglones = (items: RenglonDto[]) =>
  r2(items.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio_unitario) * Number(i.descuento_pct) / 100, 0));

export const descuentoGeneral = (escrito: number | null | undefined, enRenglones: number) =>
  escrito == null ? 0 : Math.max(0, r2(Number(escrito) - enRenglones));

export const totalCuadre = (c: { subtotal: number; descuentoGeneral: number; iva: number; percepciones: number }) =>
  r2(c.subtotal - c.descuentoGeneral + c.iva + c.percepciones);

// Importes escritos a mano: acepta "1234.5", "1234,5" y "1.234,50". Vacío = 0; texto inválido = NaN.
export function leerImporte(v: string): number {
  const t = v.trim().replace(/\s|\$/g, "");
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}
