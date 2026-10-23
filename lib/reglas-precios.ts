// Reglas de precios compartidas por la pantalla de productos (app/panel/productos) y el importador de listas
// (lib/scripts/importar-lista.ts). Los márgenes salen de la tabla margenes_categoria.

export type MargenCategoria = { categoria: string; presentacion: string; margen: number };

// Reventa como % del precio público (valor inicial del formulario de productos).
export const PCT_REVENTA = 93;

// Ignora tildes y mayúsculas ("ARTÍCULOS" en productos vs "ARTICULOS" en margenes_categoria).
export const norm = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Margen sugerido según categoría (y presentación si es fraccionado; si no, la fila con presentación "No").
export function margenSugerido(margenes: MargenCategoria[], p: { categoria: string; es_fraccion: boolean; tipo_fraccion: string | null }) {
  const cat = norm(p.categoria).replace(/s$/, "");
  const rows = margenes.filter((m) => norm(m.categoria).replace(/s$/, "") === cat);
  const pres = p.es_fraccion ? rows.find((m) => norm(m.presentacion) === norm(p.tipo_fraccion)) : rows.find((m) => m.presentacion === "No");
  return pres ? Number(pres.margen) : null;
}

// Precio público = costo × (1 + margen/100), redondeado hacia arriba a la centena.
export const precioPublico = (costo: number, margen: number) => Math.ceil((costo * (1 + margen / 100)) / 100) * 100;

export const precioReventa = (publico: number, pct = PCT_REVENTA) => (publico > 0 ? Math.round((publico * pct) / 100) : 0);

// Margen que se guarda en precios: (precio − costo) / costo × 100.
export const margenDe = (precio: number, costo: number) => (costo > 0 ? ((precio - costo) / costo) * 100 : 0);

// Costo neto con el descuento del proveedor.
export const costoConDescuento = (lista: number, descPct: number) => Math.round(lista * (1 - descPct / 100) * 100) / 100;
