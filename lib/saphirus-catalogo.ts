export type SaphirusCard = {
  id: number;
  id_producto: number;
  aroma: string;
  nombre: string;
  marca: string | null;
  ean: string | null;
  sku: string | null;
  imagen_url: string | null;
  cantidad: number;
  tamano: string;
  usuario_actualizacion: string | null;
  fecha_actualizacion: string;
  producto_nombre?: string;
  stock_actual?: number;
};

export type SaphirusTotal = {
  id_producto: number;
  nombre: string;
  actual: number;
  suma: number;
  diferencia: number;
  tarjetas: number;
};

export function totalesPorProducto(cards: SaphirusCard[]): SaphirusTotal[] {
  const mapa = new Map<number, SaphirusTotal>();
  for (const c of cards) {
    const id = Number(c.id_producto);
    if (!id) continue;
    const prev = mapa.get(id) || {
      id_producto: id,
      nombre: c.producto_nombre || c.nombre,
      actual: Number(c.stock_actual || 0),
      suma: 0,
      diferencia: 0,
      tarjetas: 0,
    };
    prev.suma += Number(c.cantidad) || 0;
    prev.tarjetas++;
    mapa.set(id, prev);
  }
  return [...mapa.values()]
    .map((t) => ({ ...t, diferencia: t.suma - t.actual }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function normalizar(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Busca sin distinguir mayúsculas ni acentos: "bebe" encuentra "Bebé".
export function coincideCard(c: SaphirusCard, texto: string): boolean {
  const q = normalizar(texto);
  if (!q) return true;
  return normalizar(
    [c.nombre, c.aroma, c.marca, c.ean, c.sku, c.producto_nombre, c.id_producto].join(" "),
  ).includes(q);
}
