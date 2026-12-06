// Importador de listas de precios de proveedor (CSV). No usa tablas ni columnas nuevas:
// - Formato del archivo: configuraciones_mapeo (por id_mapeo, o el mismo objeto enviado en el pedido).
// - Vínculo fila → producto: alias_producto_proveedor (descripción exacta, normalizada como en la Edge Function),
//   si no hay alias, el código del proveedor ya vinculado en items_compra de sus comprobantes, y si tampoco,
//   el vínculo que confirmó una persona (vinculos_confirmados). Sin vínculo exacto, se sugieren productos parecidos
//   (estado "sugerida"): no se aplican solos. Al aplicar, un vínculo confirmado se guarda como alias.
// - Reglas: lib/reglas-precios.ts (margenes_categoria sobre costo con IVA + percepción + retención, redondeo a la
//   centena, reventa 87% en ARTÍCULOS y 93% en el resto) y el umbral de 50%
//   de diferencia "sospechosa" de CostosComprobantes. tipo_cambio según el check de historial_precios:
//   AUMENTO_GENERAL si el precio sube, DESCUENTO si baja (COMPROBANTE y MANUAL quedan para sus orígenes).
// - Escribe: precios, productos.precio_referencia, historial_costos, historial_precios y
//   historial_costos_producto (tipo_fuente 'lista'; solo con alias, por su FK a alias_producto_proveedor).
// Requiere el cliente con sesión de administrador (las políticas de precios/productos exigen es_admin).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/supabase/schema/database.types";
import { calcular, IVA_DEFAULT, ivaDeProducto } from "@/lib/calculos-costos";
import { propagarDependientes } from "@/lib/recalcular-costo";
import { ALICUOTAS_IVA, IVA_PCT, margenDe, margenSugerido, pctReventa, precioPublico, precioReventa, TOLERANCIA_LISTA, type MargenCategoria } from "@/lib/reglas-precios";

type Sb = SupabaseClient<Database>;
type MapeoRow = Database["public"]["Tables"]["configuraciones_mapeo"]["Row"];
export type Mapeo = Pick<MapeoRow, "tipo_origen" | "columna_codigo" | "columna_descripcion" | "columna_precio" | "columna_descuento" | "separador_csv" | "fila_inicio"> & {
  columna_precio_sugerido?: string | null;
  columna_kg?: string | null;
};

export type EntradaLista = {
  id_proveedor: number;
  contenido: string; // texto del CSV
  nombre_lista: string; // queda en documento_ref / numero_documento / origen_cambio
  fecha_lista: string; // YYYY-MM-DD → historial_costos_producto.fecha_documento
  id_mapeo?: number;
  mapeo?: Mapeo;
  usuario?: string;
  // Vínculos confirmados a mano en la pantalla: número de fila → id_producto. Al aplicar, quedan como alias.
  vinculos_confirmados?: Record<number, number>;
  // La lista trae precios finales con IVA (21%): el costo neto se obtiene dividiendo por 1,21.
  lista_con_iva?: boolean;
  // Alícuota del IVA incluido en la lista (10,5 / 21 / 27). Sin valor válido: 21 (como antes).
  lista_iva_pct?: number;
  // Datos de la lista que se guardan con la traza (panel Proveedor → Lista actual).
  marca?: string;
  costo_tipo?: "sin_iva_sin_desc" | "sin_iva_con_desc" | "con_iva_sin_desc" | "con_iva_con_desc";
  archivo_path?: string;
  id_archivo_drive?: string;
};

export const ivaDeLista = (e: { lista_iva_pct?: unknown }) =>
  (ALICUOTAS_IVA as readonly number[]).includes(Number(e.lista_iva_pct)) ? Number(e.lista_iva_pct) : IVA_PCT;

// baja: el costo de la lista es menor al actual. No se aplica: queda para confirmar en Productos (filtro "Costo bajó",
// vista v_costos_bajaron), que lee el precio de la lista de historial_costos_producto.
// sugerida: no hay alias ni código, pero hay productos parecidos. No se aplica hasta que alguien lo confirme a mano.
export type EstadoFila = "aplicar" | "aplicado" | "sin_cambio" | "baja" | "sin_vincular" | "sugerida" | "sospechosa" | "sin_margen" | "invalida" | "error";

export type Sugerencia = { id_producto: number; producto: string; score: number };

export type FilaLista = {
  fila: number;
  codigo: string | null;
  descripcion: string;
  precio_lista: number | null;
  descuento_pct: number;
  // Precio sugerido al público de la lista (con IVA) y contenido por unidad (KG x U.).
  precio_sugerido: number | null;
  kg_u: number | null;
  id_producto: number | null;
  producto: string | null;
  vinculo: "ean" | "alias" | "codigo_comprobante" | "manual" | null;
  sugerencias?: Sugerencia[];
  costo_anterior: number | null;
  costo_nuevo: number | null;
  variacion_costo_pct: number | null;
  margen: number | null;
  margen_origen: "actual" | "categoria" | null;
  precio_publico_anterior: number | null;
  precio_publico_nuevo: number | null;
  precio_reventa_nuevo: number | null;
  tipo_cambio: "AUMENTO_GENERAL" | "DESCUENTO" | null;
  estado: EstadoFila;
  detalle: string;
};

export type ResultadoLista = {
  estado: "invalido" | "sin_permiso" | "simulado" | "aplicado" | "aplicado_con_errores";
  resumen: Partial<Record<EstadoFila, number>>;
  filas: FilaLista[];
  errores: string[];
  // Productos activos para elegir a mano un vínculo (solo si hay filas sin vincular o sugeridas).
  catalogo?: { id_producto: number; nombre: string }[];
};

// --- Semejanza entre descripciones ---------------------------------------------------------------------
// Compara la descripción de la lista con nombres de producto y con alias del proveedor. Es una sugerencia:
// nunca vincula sola; la confirma una persona en la pantalla.

const PALABRAS_VACIAS = new Set(["de", "del", "la", "el", "p", "para", "y", "x", "con", "en"]);
const SINONIMOS: Record<string, string> = {
  lts: "l", lt: "l", litro: "l", litros: "l", ml: "ml", cc: "ml", gr: "g", grs: "g", gramo: "g", gramos: "g",
  kgs: "kg", kilo: "kg", kilos: "kg", un: "u", unidad: "u", unidades: "u", rep: "repuesto", repuesto: "repuesto",
};

// Pasa a minúsculas sin acentos, separa número+unidad ("100gr" → "100 gr"), unifica sinónimos y saca palabras vacías.
export function normalizarTexto(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/(\d)[,.](\d)/g, "$1#$2") // decimales (3,2 / 3.2) protegidos; el resto de los signos se borra
    .replace(/(\d)\s*(gr|grs|g|kg|kgs|ml|cc|lts|lt|l)\b/g, "$1 $2")
    .replace(/[^a-z0-9#% ]+/g, " ")
    .replace(/#/g, ".")
    .split(/\s+/)
    .map((t) => SINONIMOS[t] ?? t)
    .filter((t) => t && !PALABRAS_VACIAS.has(t))
    .join(" ");
}

function trigramas(s: string): Map<string, number> {
  const t = ` ${s} `;
  const m = new Map<string, number>();
  for (let i = 0; i < t.length - 2; i++) {
    const g = t.slice(i, i + 3);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

// Coeficiente de Dice sobre trigramas: tolera errores de tipeo y plurales ("Gamuzo" ~ "Gamuza").
type Huella = { n: string; t: Map<string, number>; tam: number; medidas: string };
const huella = (s: string): Huella => {
  const n = normalizarTexto(s);
  const t = trigramas(n);
  let tam = 0;
  for (const v of t.values()) tam += v;
  return { n, t, tam, medidas: (n.match(/\d+(\.\d+)?/g) ?? []).join(" ") };
};

function puntaje(a: Huella, b: Huella): number {
  if (!a.n || !b.n) return 0;
  if (a.n === b.n) return 1;
  let inter = 0;
  for (const [g, v] of a.t) inter += Math.min(v, b.t.get(g) ?? 0);
  let score = a.tam + b.tam ? (2 * inter) / (a.tam + b.tam) : 0;
  // Si ambas traen medidas y no coinciden (250 cc vs 500 cc), no es el mismo producto.
  if (a.medidas && b.medidas && a.medidas !== b.medidas) score *= 0.7;
  return Math.round(score * 1000) / 1000;
}

export function similitud(a: string, b: string): number {
  return puntaje(huella(a), huella(b));
}

// Devuelve hasta `max` candidatos con puntaje ≥ `minimo`, sin repetir producto (se queda con el mejor).
const cacheHuella = new WeakMap<object, Huella>(); // el catálogo se procesa una sola vez, no por cada fila
export function sugerir(descripcion: string, candidatos: { id_producto: number; nombre: string }[], max = 3, minimo = 0.5): Sugerencia[] {
  const d = huella(descripcion);
  const mejor = new Map<number, Sugerencia>();
  for (const c of candidatos) {
    let hc = cacheHuella.get(c);
    if (!hc) { hc = huella(c.nombre); cacheHuella.set(c, hc); }
    const score = puntaje(d, hc);
    if (score < minimo) continue;
    const prev = mejor.get(c.id_producto);
    if (!prev || score > prev.score) mejor.set(c.id_producto, { id_producto: c.id_producto, producto: c.nombre, score });
  }
  return [...mejor.values()].sort((x, y) => y.score - x.score).slice(0, max);
}

// Descuento de lista que se propaga al producto: solo si 0 < D% <= 40 (mismo tope que resolver_comprobante). 0 o vacío = 0%: no se toca.
const descuentoPropagable = (d: number) => (Number(d) > 0 && Number(d) <= 40 ? Number(d) : null);
// Total Y = X − X·D% + X·IVA% + X·IB% + X·PI% (misma regla única de lib/calculos-costos.ts).
const totalY = (x: number, d: number, p: { iva_pct?: unknown; tiene_iva?: boolean; percepcion_pct?: unknown; retencion_pct?: unknown }) =>
  calcular({
    X: x, descPct: d,
    ivaPct: ivaDeProducto(p),
    piibbPct: Number(p.percepcion_pct) || 0, pivaPct: Number(p.retencion_pct) || 0,
  }).total;
export const UMBRAL_SOSPECHOSA = 50; // % de cambio de costo (mismo criterio que CostosComprobantes)
const MAX_FILAS = 5000;
const LOTE = 200;

// --- Lectura del CSV ---------------------------------------------------------------------------------

export function parsearCsv(texto: string, sep: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [], campo = "", comillas = false;
  const t = texto.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"' && campo === "") comillas = true;
    else if (c === sep) { fila.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo); filas.push(fila); fila = []; campo = "";
    } else campo += c;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

// Números en formato argentino ("$ 1.234,56") o con punto decimal ("1234.56").
export function parsearNumero(v: string | undefined): number | null {
  let s = (v ?? "").replace(/[$\s%]/g, "").trim();
  if (!s) return null;
  const coma = s.lastIndexOf(","), punto = s.lastIndexOf(".");
  if (coma >= 0 && punto >= 0) s = coma > punto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (coma >= 0) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const letraAIndice = (l: string) => [...l.toUpperCase()].reduce((a, ch) => a * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
const normCab = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const palabrasCab = (t: string) => normCab(t).replace(/[^a-z0-9%]+/g, " ").trim().split(/\s+/).filter(Boolean);

// Parecido entre una celda de cabecera y el nombre pedido. El OCR parte los encabezados en varias líneas
// ("PRECIO LISTA (POR UNIDAD" / "SIN IVA)") y agrega títulos arriba, así que no alcanza con igualdad exacta.
const puntajeCab = (celda: string, pedida: string) => {
  const a = normCab(celda), b = normCab(pedida);
  if (!a || !b) return 0;
  if (a === b) return 4;
  if (a.startsWith(b) || b.startsWith(a)) return 3;
  if (b.length >= 8 && (a.includes(b) || b.includes(a))) return 2;
  const ta = new Set(palabrasCab(celda));
  const comunes = palabrasCab(pedida).filter((p) => ta.has(p)).length;
  return comunes >= 2 ? 1 : 0;
};

// La mejor celda de la cabecera para un nombre pedido (0 si no hay parecido).
const mejorCelda = (cab: string[], c: string | null | undefined) => {
  if (!c) return -1;
  let mejor = -1, mejorPuntaje = 0;
  cab.forEach((x, i) => {
    const p = puntajeCab(x, c);
    if (p > mejorPuntaje) { mejor = i; mejorPuntaje = p; }
  });
  return mejor;
};

// Las columnas de configuraciones_mapeo pueden ser el nombre de la cabecera, un número (1 = primera) o una letra (A).
// La fila de cabecera se busca en las primeras filas (las listas traen títulos antes): la que mejor coincide
// con los nombres pedidos, exigiendo descripción y precio. Si no hay nombres, se resuelve por posición.
export function resolverColumnas(filas: string[][], m: Mapeo) {
  const ini = Math.max(1, m.fila_inicio ?? 1);
  const pedidas = [m.columna_descripcion, m.columna_precio, m.columna_codigo, m.columna_descuento, m.columna_precio_sugerido, m.columna_kg];
  let cabecera = -1, mejorPuntaje = 0;
  for (let i = 0; i < Math.min(filas.length, 60); i++) {
    const cab = (filas[i] ?? []).map(normCab);
    if (mejorCelda(cab, m.columna_descripcion) < 0 || mejorCelda(cab, m.columna_precio) < 0) continue;
    const puntaje = pedidas.reduce((n, c) => n + (mejorCelda(cab, c) >= 0 ? 1 : 0), 0);
    if (puntaje > mejorPuntaje) { cabecera = i; mejorPuntaje = puntaje; }
  }
  const conCabecera = cabecera >= 0;
  const cab = conCabecera ? (filas[cabecera] ?? []).map(normCab) : [];
  const porNombre = (c: string | null | undefined) => (conCabecera ? mejorCelda(cab, c) : -1);
  const porPosicion = (c: string | null | undefined) =>
    !c ? -1 : /^\d+$/.test(c.trim()) ? Number(c) - 1 : /^[a-z]{1,2}$/i.test(c.trim()) ? letraAIndice(c.trim()) : -1;
  const idx = (c: string | null | undefined) => (conCabecera ? porNombre(c) : porPosicion(c));
  let desde = conCabecera ? cabecera + 1 : ini - 1; // índice 0-based de la primera fila de datos
  if (conCabecera) {
    // Salta las líneas de continuación de la cabecera (el OCR parte los nombres en dos renglones) y las vacías.
    const iDesc = mejorCelda(cab, m.columna_descripcion), iPrecio = mejorCelda(cab, m.columna_precio);
    while (desde < filas.length) {
      const f = filas[desde];
      const desc = (f[iDesc] ?? "").trim();
      const p = iPrecio >= 0 ? parsearNumero(f[iPrecio] ?? "") : null;
      if (desc || p !== null) break;
      desde++;
    }
  }
  return {
    desde,
    codigo: idx(m.columna_codigo), descripcion: idx(m.columna_descripcion),
    precio: idx(m.columna_precio), descuento: idx(m.columna_descuento),
    precioSugerido: idx(m.columna_precio_sugerido), kg: idx(m.columna_kg),
  };
}

// --- Importación -------------------------------------------------------------------------------------

const normDesc = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim(); // igual que la Edge Function
const r2 = (n: number) => Math.round(n * 100) / 100;
const num52 = (n: number | null) => (n === null || !Number.isFinite(n) || Math.abs(n) >= 1000 ? null : r2(n)); // numeric(5,2)

// Renglones que se guardan con la lista (panel Proveedor → Ver lista): solo los vinculados y con costo X.
// Los sugeridos/sin vincular se siguen resolviendo en la pantalla de carga y quedan en el resumen.
const itemsDeLista = (idLista: number, filas: FilaLista[]) =>
  filas
    .filter((f) => f.id_producto != null && f.costo_nuevo != null && !["invalida", "sin_vincular", "sugerida"].includes(f.estado))
    .map((f) => ({
      id_lista_importada: idLista,
      id_producto: f.id_producto!,
      codigo: f.codigo,
      descripcion: f.descripcion,
      kg_u: f.kg_u,
      costo_x: f.costo_nuevo!,
      precio_sugerido: f.precio_sugerido,
      orden: f.fila,
    }));

async function enLotes<T>(ids: number[], f: (lote: number[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await f(ids.slice(i, i + LOTE));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

// registrar: deja la lista cargada (un renglón por producto nuestro, con su IdLista) sin aplicar costos ni precios.
export async function importarLista(cliente: SupabaseClient, e: EntradaLista, op: { aplicar?: boolean; registrar?: { id_lista: string } } = {}): Promise<ResultadoLista> {
  const sb = cliente as unknown as Sb;
  const fin = (estado: ResultadoLista["estado"], filas: FilaLista[] = [], errores: string[] = []): ResultadoLista => {
    const resumen: ResultadoLista["resumen"] = {};
    for (const f of filas) resumen[f.estado] = (resumen[f.estado] ?? 0) + 1;
    return { estado, resumen, filas, errores };
  };

  // 1. Entrada.
  const errores: string[] = [];
  if (!Number.isInteger(e.id_proveedor) || e.id_proveedor <= 0) errores.push("id_proveedor inválido");
  if (!e.nombre_lista?.trim()) errores.push("falta nombre_lista");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fecha_lista ?? "") || Number.isNaN(Date.parse(e.fecha_lista))) errores.push("fecha_lista debe ser YYYY-MM-DD");
  if (!e.contenido?.trim()) errores.push("el archivo está vacío");
  if (!e.id_mapeo && !e.mapeo) errores.push("falta id_mapeo o mapeo");
  if (errores.length) return fin("invalido", [], errores);

  const adm = await sb.rpc("es_admin");
  if (adm.error || !adm.data) return fin("sin_permiso", [], [adm.error?.message ?? "Se requiere sesión de administrador."]);

  const prov = await sb.from("proveedores").select("id_proveedor").eq("id_proveedor", e.id_proveedor).maybeSingle();
  if (!prov.data) return fin("invalido", [], [`No existe el proveedor ${e.id_proveedor}`]);

  let mapeo = e.mapeo ?? null;
  if (e.id_mapeo) {
    const m = await sb.from("configuraciones_mapeo").select("*").eq("id_mapeo", e.id_mapeo).maybeSingle();
    if (!m.data) return fin("invalido", [], [`No existe configuraciones_mapeo ${e.id_mapeo}`]);
    if (m.data.id_proveedor !== e.id_proveedor) return fin("invalido", [], ["El mapeo pertenece a otro proveedor"]);
    if (!m.data.activo) return fin("invalido", [], ["El mapeo está inactivo"]);
    mapeo = m.data;
  }
  if (!mapeo!.columna_descripcion || !mapeo!.columna_precio) return fin("invalido", [], ["El mapeo necesita columna_descripcion y columna_precio"]);
  if (!/csv|txt|texto/i.test(mapeo!.tipo_origen || "CSV")) return fin("invalido", [], [`tipo_origen ${mapeo!.tipo_origen}: solo se importan archivos de texto CSV`]);

  const sep = mapeo!.separador_csv || ",";
  const filasCsv = parsearCsv(e.contenido, sep);
  const col = resolverColumnas(filasCsv, mapeo!);
  if (col.descripcion < 0 || col.precio < 0) return fin("invalido", [], ["No se encontraron las columnas de descripción y precio en el archivo"]);
  const datos = filasCsv.slice(col.desde).map((f, i) => ({ n: col.desde + i + 1, f })).filter(({ f }) => f.some((c) => c.trim() !== ""));
  if (datos.length > MAX_FILAS) return fin("invalido", [], [`La lista tiene ${datos.length} filas (máximo ${MAX_FILAS})`]);

  // 2. Vínculos del proveedor: alias (descripción) y códigos ya vinculados en sus comprobantes.
  const alias = await sb.from("alias_producto_proveedor").select("descripcion_original, id_producto").eq("id_proveedor", e.id_proveedor);
  if (alias.error) return fin("invalido", [], [alias.error.message]);
  const porAlias = new Map(alias.data.map((a) => [normDesc(a.descripcion_original), a.id_producto]));
  const conAlias = new Set(alias.data.map((a) => a.id_producto));

  const porCodigo = new Map<string, Set<number>>();
  for (let desde = 0; ; desde += 1000) {
    const r = await sb.from("items_compra").select("codigo_proveedor, id_producto, comprobantes_compra!inner(id_proveedor)")
      .eq("comprobantes_compra.id_proveedor", e.id_proveedor).not("codigo_proveedor", "is", null).not("id_producto", "is", null)
      .range(desde, desde + 999);
    if (r.error) return fin("invalido", [], [r.error.message]);
    for (const it of r.data) {
      const k = it.codigo_proveedor!.trim().toLowerCase();
      if (!porCodigo.has(k)) porCodigo.set(k, new Set());
      porCodigo.get(k)!.add(it.id_producto!);
    }
    if (r.data.length < 1000) break;
  }

  // Candidatos para sugerir: alias del proveedor (su descripción) y catálogo de productos activos (su nombre).
  const catalogo: { id_producto: number; nombre: string }[] = [];
  const porEan = new Map<string, number>();
  for (let desde = 0; ; desde += 1000) {
    const r = await sb.from("productos").select("id_producto, nombre, codigo_ean").eq("estado", "ACTIVO").order("id_producto").range(desde, desde + 999);
    if (r.error) return fin("invalido", [], [r.error.message]);
    catalogo.push(...r.data.map((p) => ({ id_producto: p.id_producto, nombre: p.nombre })));
    for (const p of r.data) if (p.codigo_ean) porEan.set(String(p.codigo_ean).trim(), p.id_producto);
    if (r.data.length < 1000) break;
  }
  const pool = [...alias.data.map((a) => ({ id_producto: a.id_producto, nombre: a.descripcion_original })), ...catalogo];
  const nombrePorId = new Map(catalogo.map((p) => [p.id_producto, p.nombre]));
  const confirmados = e.vinculos_confirmados ?? {};

  // 3. Filas → producto.
  const filas: FilaLista[] = datos.map(({ n, f }) => {
    const codigo = col.codigo >= 0 ? (f[col.codigo] ?? "").trim() || null : null;
    const descripcion = (f[col.descripcion] ?? "").trim();
    const precio = parsearNumero(f[col.precio]);
    const desc = col.descuento >= 0 ? parsearNumero(f[col.descuento]) ?? 0 : 0;
    const precioSugerido = col.precioSugerido >= 0 ? parsearNumero(f[col.precioSugerido]) : null;
    const kgU = col.kg >= 0 ? parsearNumero(f[col.kg]) : null;
    const base: FilaLista = {
      fila: n, codigo, descripcion, precio_lista: precio, descuento_pct: desc, precio_sugerido: precioSugerido, kg_u: kgU,
      id_producto: null, producto: null, vinculo: null,
      costo_anterior: null, costo_nuevo: null, variacion_costo_pct: null, margen: null, margen_origen: null,
      precio_publico_anterior: null, precio_publico_nuevo: null, precio_reventa_nuevo: null, tipo_cambio: null,
      estado: "invalida", detalle: "",
    };
    if (!descripcion) return { ...base, detalle: "Fila sin descripción" };
    if (precio === null || precio <= 0) return { ...base, detalle: "Precio vacío o no numérico" };
    if (desc < 0 || desc >= 100) return { ...base, detalle: "Descuento fuera de rango" };
    // Prioridad 1: EAN exacto (código de barras único del producto).
    const idEan = codigo ? porEan.get(codigo) : undefined;
    if (idEan) return { ...base, id_producto: idEan, vinculo: "ean", estado: "aplicar" };
    const idAlias = porAlias.get(normDesc(descripcion));
    if (idAlias) return { ...base, id_producto: idAlias, vinculo: "alias", estado: "aplicar" };
    const cods = codigo ? porCodigo.get(codigo.toLowerCase()) : undefined;
    if (cods?.size === 1) return { ...base, id_producto: [...cods][0], vinculo: "codigo_comprobante", estado: "aplicar" };
    const confirmado = confirmados[n];
    if (confirmado && nombrePorId.has(confirmado)) return { ...base, id_producto: confirmado, vinculo: "manual", estado: "aplicar" };
    const sug = sugerir(descripcion, pool);
    if (sug.length) return { ...base, sugerencias: sug, estado: "sugerida", detalle: `Parecido a "${sug[0].producto}" (${Math.round(sug[0].score * 100)}%): confirmalo o elegí otro` };
    return { ...base, estado: "sin_vincular", detalle: cods && cods.size > 1 ? `El código ${codigo} está vinculado a ${cods.size} productos distintos` : "Sin alias, código ni parecido en el catálogo" };
  });

  const vistos = new Map<number, number>();
  for (const f of filas) {
    if (f.estado !== "aplicar") continue;
    if (vistos.has(f.id_producto!)) { f.estado = "invalida"; f.detalle = `Producto repetido (ya aparece en la fila ${vistos.get(f.id_producto!)})`; }
    else vistos.set(f.id_producto!, f.fila);
  }

  // 4. Productos y precios reales + márgenes por categoría.
  const ids = [...vistos.keys()];
  let productos: Database["public"]["Tables"]["productos"]["Row"][] = [];
  let precios: Database["public"]["Tables"]["precios"]["Row"][] = [];
  let margenes: MargenCategoria[] = [];
  try {
    [productos, precios] = await Promise.all([
      enLotes(ids, (l) => sb.from("productos").select("*").in("id_producto", l)),
      enLotes(ids, (l) => sb.from("precios").select("*").in("id_producto", l)),
    ]);
    const m = await sb.from("margenes_categoria").select("categoria, presentacion, margen");
    if (m.error) throw new Error(m.error.message);
    margenes = m.data;
  } catch (err) {
    return fin("invalido", filas, [String(err)]);
  }
  const prodPorId = new Map(productos.map((p) => [p.id_producto, p]));
  const precioPorId = new Map(precios.map((p) => [p.id_producto, p]));

  // 5. Reglas.
  for (const f of filas) {
    if (f.estado !== "aplicar") continue;
    const p = prodPorId.get(f.id_producto!);
    if (!p) { f.estado = "invalida"; f.detalle = "El producto vinculado no existe"; continue; }
    const pr = precioPorId.get(p.id_producto);
    f.producto = p.nombre;
    // Costo base LIMPIO (X): precio de lista sin descuento y, si la lista trae IVA, sin IVA. Se compara contra productos.costo_base
    // (no contra precios.costo_unitario, que es el Total Y). Sin costo_base previo => "sin costo previo" (0), no se inventa comparación.
    f.costo_anterior = Number(p.costo_base) > 0 ? Number(p.costo_base) : 0;
    f.costo_nuevo = e.lista_con_iva ? Math.round((f.precio_lista! / (1 + ivaDeLista(e) / 100)) * 100) / 100 : f.precio_lista!;
    f.precio_publico_anterior = pr ? Number(pr.precio_publico) : 0;
    f.variacion_costo_pct = f.costo_anterior > 0 ? r2((f.costo_nuevo / f.costo_anterior - 1) * 100) : null;
    // Un descuento de lista válido (0 < D% <= 40) y distinto del del producto se propaga a futuro aunque el costo base no cambie.
    // 0 o vacío = 0%: no se inventa ni se borra ningún descuento existente.
    const dNuevo = descuentoPropagable(f.descuento_pct);
    const soloDescuento = dNuevo != null && Math.abs(dNuevo - (Number(p.descuento_pct) || 0)) > 0.005;
    if (f.costo_anterior > 0 && Math.abs(f.costo_nuevo - f.costo_anterior) < 0.005 && !soloDescuento) { f.estado = "sin_cambio"; f.detalle = "El costo ya coincide"; continue; }
    if (f.costo_anterior > 0 && f.costo_nuevo < f.costo_anterior * (1 - TOLERANCIA_LISTA)) {
      f.estado = "baja";
      f.detalle = `El costo baja ${f.variacion_costo_pct}% (${f.costo_anterior} → ${f.costo_nuevo}): no se aplica, ` +
        (conAlias.has(p.id_producto) ? "queda para confirmar en Productos → Costo bajó" : "y el producto no tiene alias con este proveedor: revisalo a mano");
      continue;
    }
    if (f.variacion_costo_pct !== null && Math.abs(f.variacion_costo_pct) > UMBRAL_SOSPECHOSA) {
      f.estado = "sospechosa"; f.detalle = `El costo cambia ${f.variacion_costo_pct}% (más de ${UMBRAL_SOSPECHOSA}%): revisalo a mano en Productos`; continue;
    }
    const actual = pr ? Number(pr.margen_publico) : 0;
    const sug = actual > 0 ? null : margenSugerido(margenes, p);
    f.margen = actual > 0 ? actual : sug;
    f.margen_origen = actual > 0 ? "actual" : sug !== null ? "categoria" : null;
    if (f.margen === null || f.margen <= 0) { f.estado = "sin_margen"; f.detalle = `Sin margen en el producto ni en margenes_categoria para ${p.categoria}${p.es_fraccion ? ` / ${p.tipo_fraccion}` : ""}`; continue; }
    f.precio_publico_nuevo = precioPublico(totalY(f.costo_nuevo, descuentoPropagable(f.descuento_pct) ?? (Number(p.descuento_pct) || 0), p), f.margen);
    f.precio_reventa_nuevo = precioReventa(f.precio_publico_nuevo, pctReventa(p.categoria));
    f.tipo_cambio = f.precio_publico_nuevo > f.precio_publico_anterior ? "AUMENTO_GENERAL" : f.precio_publico_nuevo < f.precio_publico_anterior ? "DESCUENTO" : null;
    f.detalle = `Costo ${f.costo_anterior} → ${f.costo_nuevo}; público ${f.precio_publico_anterior} → ${f.precio_publico_nuevo} (margen ${f.margen}% ${f.margen_origen === "actual" ? "del producto" : "de la categoría"})`;
  }

  if (!op.aplicar) {
    // Cargar la lista: solo los productos nuestros (con alias de este proveedor); lo demás se ignora.
    if (op.registrar) {
      const usuarioReg = (e.usuario?.trim() || "importador-listas").slice(0, 150);
      const reg = filas
        .filter((f) => f.id_producto && f.precio_lista != null && conAlias.has(f.id_producto) && ["aplicar", "sin_cambio", "baja", "sospechosa", "sin_margen"].includes(f.estado))
        .map((f) => ({
          // Precio de la lista SIN restarle el descuento (regla de Ly: el costo base no resta el descuento; el descuento va aparte).
          id_producto: f.id_producto!, id_proveedor: e.id_proveedor,
          precio_unitario: e.lista_con_iva ? Math.round((f.precio_lista! / (1 + ivaDeLista(e) / 100)) * 100) / 100 : f.precio_lista!,
          descuento_pct: f.descuento_pct,
          fecha_documento: e.fecha_lista, tipo_fuente: "lista", numero_documento: op.registrar!.id_lista.slice(0, 50), usuario_responsable: usuarioReg,
        }));
      if (reg.length) {
        const h = await sb.from("historial_costos_producto").upsert(reg, { onConflict: "id_producto,id_proveedor,precio_unitario,fecha_documento", ignoreDuplicates: true });
        if (h.error) return fin("invalido", filas, ["historial_costos_producto: " + h.error.message]);
      }
      // Traza + renglones vinculados para el panel Proveedor, aunque todavía no se apliquen costos.
      const resumenLista: Record<string, number> = {};
      for (const f of filas) resumenLista[f.estado] = (resumenLista[f.estado] ?? 0) + 1;
      const traza = await sb.from("listas_importadas").insert({
        id_proveedor: e.id_proveedor, nombre_lista: e.nombre_lista.trim().slice(0, 200), fecha_lista: e.fecha_lista,
        usuario_responsable: usuarioReg, filas_totales: filas.length, resumen: resumenLista, estado_final: "registrada",
        marca: e.marca?.trim() || null, costo_tipo: e.costo_tipo ?? null,
        archivo_path: e.archivo_path ?? null, id_archivo_drive: e.id_archivo_drive ?? null,
      }).select("id_lista_importada").single();
      if (traza.error || !traza.data) return fin("invalido", filas, ["listas_importadas: " + (traza.error?.message ?? "sin id")]);
      const items = itemsDeLista(traza.data.id_lista_importada, filas);
      if (items.length) {
        const ins = await sb.from("items_lista_importada").insert(items);
        if (ins.error) return fin("simulado", filas, ["items_lista_importada: " + ins.error.message]);
      }
    }
    const pendientes = filas.some((f) => f.estado === "sugerida" || f.estado === "sin_vincular");
    return { ...fin("simulado", filas), catalogo: pendientes ? catalogo : undefined };
  }

  // 6. Escritura por producto (cada paso informa su error en la fila).
  const usuario = (e.usuario?.trim() || "importador-listas").slice(0, 150);
  const nombre = e.nombre_lista.trim();
  const ahora = new Date().toISOString();
  let fallas = 0;
  const eanAsignados = new Set<string>();
  for (const f of filas) {
    // Bajas: solo se guarda el precio de lista (con alias) para que aparezcan en v_costos_bajaron.
    if (f.estado === "baja" && conAlias.has(f.id_producto!)) {
      const h = await sb.from("historial_costos_producto").upsert({
        id_producto: f.id_producto!, id_proveedor: e.id_proveedor, precio_unitario: f.costo_nuevo!, descuento_pct: f.descuento_pct, fecha_documento: e.fecha_lista,
        tipo_fuente: "lista", numero_documento: nombre.slice(0, 50), usuario_responsable: usuario,
      }, { onConflict: "id_producto,id_proveedor,precio_unitario,fecha_documento", ignoreDuplicates: true });
      if (h.error) { f.estado = "error"; f.detalle = "historial_costos_producto: " + h.error.message; fallas++; }
      continue;
    }
    if (f.estado !== "aplicar") continue;
    const id = f.id_producto!, costo = f.costo_nuevo!, pub = f.precio_publico_nuevo!, rev = f.precio_reventa_nuevo!;
    // Vínculo confirmado a mano: queda como alias para que la próxima lista lo tome sola.
    if (f.vinculo === "manual" && !alias.data.some((a) => a.id_producto === id && normDesc(a.descripcion_original) === normDesc(f.descripcion))) {
      const al = await sb.from("alias_producto_proveedor").insert({ id_proveedor: e.id_proveedor, descripcion_original: f.descripcion, id_producto: id, usuario_responsable: (e.usuario?.trim() || "importador-listas").slice(0, 100) });
      if (al.error) { f.estado = "error"; f.detalle = "alias_producto_proveedor: " + al.error.message; fallas++; continue; }
      alias.data.push({ descripcion_original: f.descripcion, id_producto: id });
      conAlias.add(id);
    }
    const pr = precioPorId.get(id);
    const dProp = descuentoPropagable(f.descuento_pct);
    const base = totalY(costo, dProp ?? (Number(prodPorId.get(id)!.descuento_pct) || 0), prodPorId.get(id)!); // Total Y: lo que va a precios.costo_unitario
    const valores = {
      costo_unitario: r2(base), margen_publico: r2(margenDe(pub, base)), precio_publico: pub,
      margen_reventa: r2(margenDe(rev, base)), precio_reventa: rev, fecha_actualizacion: ahora,
    };
    const w = pr
      ? await sb.from("precios").update(valores).eq("id_producto", id)
      : await sb.from("precios").insert({ id_producto: id, ...valores });
    if (w.error) { f.estado = "error"; f.detalle = "precios: " + w.error.message; fallas++; continue; }

    // EAN: si el producto no tiene código de barras y la lista trae uno de 12–14 dígitos libre, se completa.
    // Nunca se pisa un EAN distinto ya cargado ni se asigna un EAN que ya tiene otro producto.
    const eanNuevo = f.codigo && /^\d{12,14}$/.test(f.codigo) && !prodPorId.get(id)!.codigo_ean && !porEan.has(f.codigo) && !eanAsignados.has(f.codigo) ? f.codigo : null;
    if (eanNuevo) { eanAsignados.add(eanNuevo); porEan.set(eanNuevo, id); }
    const pasos = await Promise.all([
      sb.from("productos").update({ costo_base: costo, ...(dProp != null ? { descuento_pct: dProp } : {}), precio_referencia: false, fecha_actualizacion: ahora, usuario_actualizacion: usuario, ...(eanNuevo ? { codigo_ean: eanNuevo } : {}) }).eq("id_producto", id),
      // Si solo cambió el descuento (el costo base es el mismo) no se registra un cambio de costo inexistente.
      (f.costo_anterior ?? 0) > 0 && Math.abs(costo - (f.costo_anterior ?? 0)) < 0.005
        ? Promise.resolve({ error: null })
        : sb.from("historial_costos").insert({ id_producto: id, costo_anterior: f.costo_anterior ?? 0, costo_nuevo: costo, origen_cambio: `LISTA ${nombre}`.slice(0, 50), usuario_responsable: usuario }),
      f.tipo_cambio
        ? sb.from("historial_precios").insert({
            id_producto: id, precio_anterior: f.precio_publico_anterior || null, precio_nuevo: pub, tipo_cambio: f.tipo_cambio,
            porcentaje_cambio: f.precio_publico_anterior ? num52((pub / f.precio_publico_anterior - 1) * 100) : null,
            margen_anterior: num52(pr ? Number(pr.margen_publico) : null), margen_nuevo: num52(valores.margen_publico),
            usuario_responsable: usuario.slice(0, 100), documento_ref: nombre.slice(0, 100), motivo: `Lista de precios del proveedor ${e.id_proveedor} (${e.fecha_lista})`,
          })
        : Promise.resolve({ error: null }),
      conAlias.has(id)
        ? sb.from("historial_costos_producto").upsert({
            id_producto: id, id_proveedor: e.id_proveedor, precio_unitario: costo, descuento_pct: f.descuento_pct, fecha_documento: e.fecha_lista,
            tipo_fuente: "lista", numero_documento: nombre.slice(0, 50), usuario_responsable: usuario,
          }, { onConflict: "id_producto,id_proveedor,precio_unitario,fecha_documento", ignoreDuplicates: true })
        : Promise.resolve({ error: null }),
    ]);
    const errs = pasos.map((x, i) => x.error && `${["productos", "historial_costos", "historial_precios", "historial_costos_producto"][i]}: ${x.error.message}`).filter(Boolean);
    if (errs.length) { f.estado = "error"; f.detalle = `Precio actualizado, pero falló: ${errs.join("; ")}`; fallas++; }
    else {
      f.estado = "aplicado"; if (!conAlias.has(id)) f.detalle += " · sin historial por proveedor (el producto no tiene alias con este proveedor)";
      // Los hijos y las recetas que dependen de este producto se recalculan solos (costo base y Total Y); los precios cargados no se tocan.
      try { await propagarDependientes(sb as unknown as SupabaseClient, id, false); } catch { /* no falla la importación por la propagación */ }
    }
  }
  // Trazabilidad: una fila por importación aplicada (tabla listas_importadas).
  // Si ninguna fila cambió nada (segunda pasada), no hay importación que registrar.
  const estadoFinal = fallas ? "aplicado_con_errores" : "aplicado";
  const huboCambios = filas.some((f) => f.estado === "aplicado" || f.estado === "error");
  if (!huboCambios) return fin(estadoFinal, filas, []);
  const resumenLista: Record<string, number> = {};
  for (const f of filas) resumenLista[f.estado] = (resumenLista[f.estado] ?? 0) + 1;
  const traza = await sb.from("listas_importadas").insert({
    id_proveedor: e.id_proveedor, nombre_lista: nombre.slice(0, 200), fecha_lista: e.fecha_lista,
    usuario_responsable: usuario, filas_totales: filas.length, resumen: resumenLista, estado_final: estadoFinal,
    marca: e.marca?.trim() || null, costo_tipo: e.costo_tipo ?? null,
    archivo_path: e.archivo_path ?? null, id_archivo_drive: e.id_archivo_drive ?? null,
  }).select("id_lista_importada").single();
  if (traza.error || !traza.data) return fin(estadoFinal, filas, ["listas_importadas (la lista se aplicó, falta la trazabilidad): " + (traza.error?.message ?? "sin id")]);
  const items = itemsDeLista(traza.data.id_lista_importada, filas);
  if (items.length) {
    const ins = await sb.from("items_lista_importada").insert(items);
    if (ins.error) return fin(estadoFinal, filas, ["items_lista_importada: " + ins.error.message]);
  }
  return fin(estadoFinal, filas);
}
