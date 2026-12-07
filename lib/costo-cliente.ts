// Escritura de costos desde pantallas: UNA sola vía. El costo que se escribe es el COSTO BASE (limpio: sin descuento, IVA ni percepciones) y el
// servidor (/api/admin/productos/recalcular → lib/recalcular-costo.ts) calcula el Total Y, lo guarda en precios.costo_unitario, recalcula precios
// y propaga a hijos y recetas. Ninguna pantalla escribe precios.costo_unitario directamente.
import { ivaDeProducto } from "@/lib/calculos-costos";

export type CondicionesCosto = {
  descuento_pct?: number | string | null; descuento_02_pct?: number | string | null; descuento_03_pct?: number | string | null;
  iva_pct?: number | string | null; tiene_iva?: boolean | null;
  percepcion_pct?: number | string | null; retencion_pct?: number | string | null;
};

export type ResultadoCosto = { ok: boolean; error?: string; total?: number; publico?: number; reventa?: number; hijos?: number };

// Cuerpo de la API: se completa con las condiciones del producto (0 % = 0, nunca se inventa un descuento).
export const cuerpoCosto = (id: number, X: number, c: CondicionesCosto) => ({
  id_producto: id, X: Number(X) || 0, descPct: Number(c.descuento_pct) || 0,
  desc2Pct: Number(c.descuento_02_pct) || 0, desc3Pct: Number(c.descuento_03_pct) || 0, ivaPct: ivaDeProducto(c),
  piibbPct: Number(c.percepcion_pct) || 0, pivaPct: Number(c.retencion_pct) || 0,
});

// Después de editar algo que cambia el costo de OTROS productos (cantidad de un hijo, formulario de edición): recalcula hijos y recetas
// (costo base y Total Y) sin tocar los precios cargados. No falla la pantalla si el servidor no responde.
export async function propagarDependientes(id: number): Promise<number> {
  try {
    const res = await fetch("/api/admin/productos/recalcular", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_producto: id, solo_dependientes: true }),
    });
    const j = await res.json().catch(() => ({}));
    return res.ok ? Number(j.hijos) || 0 : 0;
  } catch { return 0; }
}

export async function aplicarCostoBase(id: number, X: number, c: CondicionesCosto): Promise<ResultadoCosto> {
  const res = await fetch("/api/admin/productos/recalcular", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpoCosto(id, X, c)),
  });
  const j = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, total: j.total, publico: j.publico, reventa: j.reventa, hijos: j.hijos } : { ok: false, error: j.error ?? `HTTP ${res.status}` };
}
