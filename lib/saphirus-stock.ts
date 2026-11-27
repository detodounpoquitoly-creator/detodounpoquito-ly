export type FilaSaphirus = {
  id_producto: number | null;
  marca: string;
  familia: string;
  producto: string;
  tamaño: string;
  cantidad: number;
  aromas: number;
  valida: boolean;
  motivo?: string;
};

export type DetalleSaphirus = FilaSaphirus & {
  nombre_producto?: string;
  stock_actual?: number;
  estado_producto?: string;
  imagen_url?: string | null;
};

export type ResumenSaphirus = {
  filas: number;
  validas: number;
  invalidas: number;
  unidades: number;
};

export type LecturaSaphirus = {
  detalle: DetalleSaphirus[];
  resumen: ResumenSaphirus;
};

export type EstadoImportacionSaphirus = "PENDIENTE" | "APROBANDO" | "APROBADO" | "PARCIAL" | "RECHAZADO";

export type ImportacionSaphirus = {
  id: number;
  estado: EstadoImportacionSaphirus;
  archivo: string;
  usuario: string;
  fecha: string;
  resumen: ResumenSaphirus;
};

const MAX_FILAS = 2000;
const MAX_CANTIDAD = 1_000_000;

export function normSaphirus(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

export function numeroSaphirus(v: unknown): number {
  let t = String(v ?? "").trim().replace(/[\s\u00a0$]/g, "");
  if (!t) return 0;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

function idProducto(v: unknown): number | null {
  const n = numeroSaphirus(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function textoValor(v: unknown): string {
  return String(v ?? "").trim();
}

function filaValida(id: number | null, cantidad: number): { valida: boolean; motivo?: string } {
  if (!id) return { valida: false, motivo: "Falta el ID del producto genérico" };
  if (!Number.isFinite(cantidad) || cantidad < 0) return { valida: false, motivo: "Cantidad inválida" };
  if (cantidad > MAX_CANTIDAD) return { valida: false, motivo: "Cantidad demasiado grande" };
  return { valida: true };
}

function agrupar(entradas: Array<Omit<FilaSaphirus, "valida" | "motivo">>): FilaSaphirus[] {
  const mapa = new Map<string, Omit<FilaSaphirus, "valida" | "motivo">>();
  for (const e of entradas) {
    const key = e.id_producto
      ? `id:${e.id_producto}`
      : `meta:${normSaphirus([e.marca, e.familia, e.producto, e.tamaño].join(" "))}`;
    const prev = mapa.get(key);
    if (prev) {
      prev.cantidad += e.cantidad;
      prev.aromas += e.aromas;
    } else {
      mapa.set(key, { ...e });
    }
  }
  return [...mapa.values()].map((e) => ({ ...e, ...filaValida(e.id_producto, e.cantidad) }));
}

export function resumenSaphirus(detalle: FilaSaphirus[]): ResumenSaphirus {
  return {
    filas: detalle.length,
    validas: detalle.filter((x) => x.valida).length,
    invalidas: detalle.filter((x) => !x.valida).length,
    unidades: detalle.filter((x) => x.valida).reduce((a, x) => a + x.cantidad, 0),
  };
}

function parseCsv(texto: string): string[][] {
  const primera = texto.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const delim = primera.includes("\t") ? "\t" : primera.includes(";") ? ";" : ",";
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') {
      comillas = true;
    } else if (c === delim) {
      fila.push(campo);
      campo = "";
    } else if (c === "\n") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else if (c !== "\r") {
      campo += c;
    }
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.some((c) => c.trim() !== ""));
}

function leerCsv(texto: string): LecturaSaphirus {
  const matriz = parseCsv(texto);
  if (matriz.length < 2) throw new Error("El CSV no tiene filas para importar");
  const head = matriz[0].map(normSaphirus);
  const col = (...nombres: string[]) => head.findIndex((h) => nombres.some((n) => h === n || h.startsWith(n)));
  const cId = col("id producto web", "id web", "idproductoweb");
  const cMarca = col("marca");
  const cFamilia = col("familia");
  const cProducto = col("producto");
  const cTamano = col("tamano", "tamaño");
  const cCantidad = col("cantidad total", "cantidad");
  const cAromas = col("aromas");
  if (cId < 0 || cCantidad < 0) throw new Error("Faltan las columnas id_producto_web y cantidad_total");
  const entradas: Array<Omit<FilaSaphirus, "valida" | "motivo">> = [];
  for (const l of matriz.slice(1, MAX_FILAS + 1)) {
    entradas.push({
      id_producto: idProducto(l[cId]),
      marca: textoValor(l[cMarca]),
      familia: textoValor(l[cFamilia]),
      producto: textoValor(l[cProducto]),
      tamaño: textoValor(l[cTamano]) || "Único",
      cantidad: numeroSaphirus(l[cCantidad]),
      aromas: cAromas >= 0 ? Math.max(1, numeroSaphirus(l[cAromas])) : 1,
    });
  }
  const detalle = agrupar(entradas);
  return { detalle, resumen: resumenSaphirus(detalle) };
}

function leerJson(texto: string): LecturaSaphirus {
  const obj = JSON.parse(texto) as unknown;
  const rows = Array.isArray(obj) ? obj : (obj as { stock?: unknown })?.stock;
  if (!Array.isArray(rows)) throw new Error("El JSON no contiene una lista stock");
  const entradas: Array<Omit<FilaSaphirus, "valida" | "motivo">> = [];
  for (const raw of rows.slice(0, MAX_FILAS) as Array<Record<string, unknown>>) {
    entradas.push({
      id_producto: idProducto(raw.id_web ?? raw.id_producto_web ?? raw.id_producto),
      marca: textoValor(raw.marca),
      familia: textoValor(raw.familia),
      producto: textoValor(raw.producto),
      tamaño: textoValor(raw.tamaño ?? raw.contenido) || "Único",
      cantidad: numeroSaphirus(raw.cantidad ?? raw.cantidad_total ?? raw.stock_local),
      aromas: 1,
    });
  }
  const detalle = agrupar(entradas);
  return { detalle, resumen: resumenSaphirus(detalle) };
}

export function leerSaphirus(texto: string): LecturaSaphirus {
  const limpio = String(texto ?? "").replace(/^\uFEFF/, "").trim();
  if (!limpio) throw new Error("El archivo está vacío");
  if (limpio.length > 2_000_000) throw new Error("El archivo supera el tamaño permitido");
  return limpio.startsWith("{") || limpio.startsWith("[") ? leerJson(limpio) : leerCsv(limpio);
}

export function enriquecerSaphirus(
  detalle: FilaSaphirus[],
  productos: Array<{ id_producto: number; nombre: string; stock_actual: number; estado: string; imagen_url?: string | null }>,
): DetalleSaphirus[] {
  const porId = new Map(productos.map((p) => [p.id_producto, p]));
  return detalle.map((f) => {
    const p = f.id_producto ? porId.get(f.id_producto) : undefined;
    if (!f.valida) return { ...f, nombre_producto: p?.nombre, stock_actual: p?.stock_actual, estado_producto: p?.estado, imagen_url: p?.imagen_url };
    if (!p) return { ...f, valida: false, motivo: "El producto genérico no existe en la web" };
    if (p.estado !== "ACTIVO") return { ...f, valida: false, motivo: `El producto está ${p.estado}`, nombre_producto: p.nombre, stock_actual: p.stock_actual, estado_producto: p.estado, imagen_url: p.imagen_url };
    return { ...f, nombre_producto: p.nombre, stock_actual: p.stock_actual, estado_producto: p.estado, imagen_url: p.imagen_url };
  });
}

export function csvPlantillaSaphirus(productos: Array<{ id_producto: number; nombre: string; marca: string | null; categoria: string; stock_actual: number }>): string {
  const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = productos.map((p) => [
    p.id_producto, p.marca || "", p.categoria, p.nombre, "Único", p.stock_actual, 0, 1,
  ]);
  return "\uFEFF" + [
    ["id_producto_web", "marca", "familia", "producto", "tamaño", "stock_actual_web", "cantidad_total", "aromas"].map(celda).join(";"),
    ...filas.map((f) => f.map(celda).join(";")),
  ].join("\r\n");
}
