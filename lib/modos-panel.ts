// Modos del panel: MOSTRADOR (conteo rápido, vendedor/admin) y CONTROL (costos y precios, solo admin).
// Lógica pura: sin base de datos. Los endpoints la usan para decidir permisos, filtrar columnas y validar entradas.

export const ALICUOTAS_IVA = [0, 10.5, 21, 27] as const;

// Mostrador: administrador, o vendedor con el permiso de stock (productos.stock).
export const puedeMostrador = (rol: string | null | undefined, permisos: string[]) =>
  rol === "administrador" || (rol === "vendedor" && permisos.includes("productos.stock"));

// Control: solo administrador. Un vendedor con productos.costos NO entra a este modo.
export const puedeControl = (rol: string | null | undefined) => rol === "administrador";

// Lista blanca de columnas que puede ver el Mostrador. Cualquier otra columna (costos, impuestos, márgenes,
// proveedor) queda fuera aunque la consulta traiga más.
export const CAMPOS_MOSTRADOR = [
  "id_producto", "codigo_interno", "nombre", "seccion", "categoria", "stock_actual",
  "id_producto_padre", "cantidad_fraccion", "tipo_fraccion",
] as const;

export type FilaMostrador = Partial<Record<(typeof CAMPOS_MOSTRADOR)[number], unknown>> & {
  precio_publico: number | null; precio_reventa: number | null;
};

export function proyectarMostrador(fila: Record<string, unknown>, precio?: { precio_publico?: unknown; precio_reventa?: unknown } | null): FilaMostrador {
  const out: Record<string, unknown> = {};
  for (const k of CAMPOS_MOSTRADOR) out[k] = fila[k] ?? null;
  out.precio_publico = precio?.precio_publico == null ? null : Number(precio.precio_publico);
  out.precio_reventa = precio?.precio_reventa == null ? null : Number(precio.precio_reventa);
  return out as FilaMostrador;
}

// Conteo: número finito, ≥ 0 y con hasta 2 decimales (como stock_actual numeric(10,2)).
export function validarConteo(v: unknown): { ok: true; valor: number } | { ok: false; error: string } {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Cantidad inválida" };
  if (Math.round(n * 100) !== n * 100) return { ok: false, error: "Máximo 2 decimales" };
  return { ok: true, valor: n };
}

export type EntradaCosto = { X: number; descPct: number; ivaPct: number; piibbPct: number; pivaPct: number };

// Costo base limpio y porcentajes. 0 es 0 (no se inventa nada). IVA solo de las alícuotas válidas.
export function validarCosto(b: Record<string, unknown>): { ok: true; valor: EntradaCosto } | { ok: false; error: string } {
  const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN);
  const X = num(b.X);
  if (!Number.isFinite(X) || X < 0) return { ok: false, error: "Costo base inválido" };
  const pct = (v: unknown) => { const n = num(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null; };
  const descPct = pct(b.descPct), piibbPct = pct(b.piibbPct), pivaPct = pct(b.pivaPct);
  if (descPct == null || piibbPct == null || pivaPct == null) return { ok: false, error: "Porcentaje fuera de 0 a 100" };
  const ivaPct = num(b.ivaPct);
  if (!(ALICUOTAS_IVA as readonly number[]).includes(ivaPct)) return { ok: false, error: "IVA debe ser 0, 10,5, 21 o 27" };
  return { ok: true, valor: { X, descPct, ivaPct, piibbPct, pivaPct } };
}
