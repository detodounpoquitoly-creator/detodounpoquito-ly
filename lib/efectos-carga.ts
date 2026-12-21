// Efectos elegidos al cargar un comprobante (bloque «4 · Efectos» de /cargadedocumentos).
// La pantalla los precarga con la regla del proveedor + tipo y solo se tocan las excepciones.
// Se guardan en efecto_* del comprobante; el trigger calc_imputa_cta_cte deriva imputa_* de ahí.

export type Accion = "suma" | "resta" | "sin_accion";
export type EfectosCarga = { cta: Accion; stock: Accion; costo: "suma" | "sin_accion" };

const ACCIONES: Accion[] = ["suma", "resta", "sin_accion"];
const TIPO_OK = /^[A-Z][A-Z0-9_]{1,40}$/;

// Lee tipo y efectos del cuerpo de la carga. Sin tipo válido no se toma nada (lo decide la lectura).
export function camposCarga(body: unknown): Record<string, string> | null {
  const b = (body ?? {}) as { tipo_comprobante?: unknown; efectos?: Partial<Record<keyof EfectosCarga, unknown>> };
  const tipo = typeof b.tipo_comprobante === "string" ? b.tipo_comprobante.trim().toUpperCase() : "";
  if (!TIPO_OK.test(tipo)) return null;
  const e = b.efectos ?? {};
  const acc = (v: unknown): Accion | null => (typeof v === "string" && (ACCIONES as string[]).includes(v) ? (v as Accion) : null);
  const cta = acc(e.cta), stock = acc(e.stock), costo = acc(e.costo);
  if (!cta || !stock || !costo || costo === "resta") return { tipo_comprobante: tipo };
  return { tipo_comprobante: tipo, efecto_cta_cte: cta, efecto_stock: stock, efecto_costo: costo };
}
