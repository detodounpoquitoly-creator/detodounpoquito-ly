// Vista previa de lo que haría aprobar_comprobante(p_costo = 'suma') con los renglones de UN comprobante.
// Mismo filtro que la función de la base: renglón vinculado, cantidad, precio e importe mayores a 0 e importe
// unitario >= 5 (un importe en 0 nunca pisa un costo); por producto manda el último renglón; las notas no
// actualizan costos. Compara X (sin descuento, sin IVA: lib/costo-renglon.ts) contra productos.costo_base.

import { costoXDeRenglon, type RenglonConCosto } from "@/lib/costo-renglon";

export type RenglonCosto = RenglonConCosto & { id_item: number | string; id_producto: number | null };
export type PreviaCostos = { sube: number; baja: number; igual: number; nuevo: number; total: number };

export function renglonesConCosto(tipo: string, items: RenglonCosto[]) {
  const porProducto = new Map<number, number>();
  if (/^nota./i.test(tipo)) return porProducto;
  for (const i of [...items].sort((a, b) => Number(a.id_item) - Number(b.id_item))) {
    const cantidad = Number(i.cantidad), precio = Number(i.precio_unitario), importe = Number(i.importe_total);
    if (!i.id_producto || !(cantidad > 0) || !(precio > 0) || !(importe > 0) || !(importe / cantidad >= 5)) continue;
    const costo = costoXDeRenglon(i);
    if (costo > 0) porProducto.set(i.id_producto, costo);
  }
  return porProducto;
}

export function previaCostos(costos: Map<number, number>, base: Map<number, number>): PreviaCostos {
  const p = { sube: 0, baja: 0, igual: 0, nuevo: 0, total: costos.size };
  for (const [id, nuevo] of costos) {
    const actual = base.get(id) ?? 0;
    if (!(actual > 0)) p.nuevo++;
    else if (nuevo > actual + 0.005) p.sube++;
    else if (nuevo < actual - 0.005) p.baja++;
    else p.igual++;
  }
  return p;
}
