import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/supabase/schema/database.types";
import { usuarioActual } from "@/lib/supabase/server";
import { vincularRenglon } from "@/lib/vincular-renglon";
import { costosHijo, precioConMargen, ivaDeProducto, totalYAlta } from "@/lib/calculos-costos";
import { ALICUOTAS_IVA, aCentena, IDS_ENVASES, envaseDe, esQuimico, costoFraccion, margenDe, margenSugerido, precioReventaCentena } from "@/lib/reglas-precios";

// POST /api/stock/nuevo — alta de productos del panel (components/panel/ProductoForm.tsx, vistas stock y gestión).
// Modo 1 — producto: { producto, precios, id_item? }
// Modo 2 — fracción de un producto ya creado: { fraccion, id_producto_padre }
// Corre con la sesión del usuario: RLS y los triggers de guardia de productos/precios vuelven a comprobar todo.
// Cada campo se guarda solo si el usuario tiene el permiso (administrador: todos):
//   productos.datos (alta) · productos.costos (costo, percepción, retención) · productos.precios (precios)
//   productos.stock (stock mínimo) · productos.publicar (estado, visible en la web) · productos.imagen
// El margen se calcula acá, sobre el costo con IVA + percepción + retención (lib/reglas-precios.ts).
type Sb = SupabaseClient<Database>;
type ProductoIn = {
  codigo_interno: string; nombre: string; marca?: string | null; categoria: string; codigo_ean?: string | null;
  tipo_fraccion?: string | null; cantidad_fraccion?: number | null;
  stock_minimo?: number; stock_actual?: number; estado?: string; visible_web?: boolean;
  tiene_iva: boolean; iva_pct?: number; costo_base?: number | null; percepcion_pct?: number; retencion_pct?: number; descuento_pct?: number;
  descripcion?: string | null; imagen_url?: string | null; seccion?: string | null; id_proveedor?: number | null;
};
type PreciosIn = { costo_unitario: number; precio_publico: number; precio_reventa: number };
type FraccionIn = { nombre: string; cantidad: number; costo: number; precioPublico: number; precioReventa: number };

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Costo y precios según permisos. Con costos: tabla precios; solo precios: fijar_precios (no expone el costo).
// costo_unitario es el Total Y (costo base − descuento + IVA + percepciones): el margen se calcula directo sobre él.
async function guardarPrecios(sb: Sb, puede: (p: string) => boolean, id: number, p: PreciosIn) {
  if (puede("productos.costos")) {
    const base = p.costo_unitario;
    const fila: Database["public"]["Tables"]["precios"]["Insert"] = { id_producto: id, costo_unitario: p.costo_unitario };
    if (puede("productos.precios")) Object.assign(fila, {
      precio_publico: p.precio_publico, precio_reventa: p.precio_reventa,
      margen_publico: base > 0 && p.precio_publico > 0 ? Math.round(margenDe(p.precio_publico, base) * 100) / 100 : 0,
      margen_reventa: base > 0 && p.precio_reventa > 0 ? Math.round(margenDe(p.precio_reventa, base) * 100) / 100 : 0,
    });
    return (await sb.from("precios").insert(fila)).error;
  }
  if (puede("productos.precios") && (p.precio_publico > 0 || p.precio_reventa > 0)) {
    return (await sb.rpc("fijar_precios", { p_id_producto: id, p_publico: p.precio_publico, p_reventa: p.precio_reventa })).error;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const { sb: cliente, user, rol, permisos } = await usuarioActual();
  if (!user) return err("Sin sesión", 401);
  const puede = (p: string) => rol === "administrador" || (rol === "vendedor" && permisos.includes(p));
  if (!puede("productos.datos")) return err("Sin permiso para crear productos", 403);
  const sb = cliente as unknown as Sb;

  const body = await req.json().catch(() => ({})) as {
    producto?: ProductoIn; precios?: PreciosIn; id_item?: number | null;
    fraccion?: FraccionIn; id_producto_padre?: number;
  };

  // ── Modo 2: fracción (hereda categoría, marca, IVA, impuestos y publicación del padre) ──────────
  if (body.fraccion) {
    const { fraccion, id_producto_padre } = body;
    if (!id_producto_padre || !fraccion.nombre?.trim() || !(fraccion.cantidad > 0)) return err("Datos de fracción incompletos");
    const { data: padre, error: ePadre } = await sb.from("productos")
      .select("categoria, marca, tiene_iva, percepcion_pct, retencion_pct, tipo_fraccion, estado, visible_web, imagen_url, costo_base, descuento_pct, iva_pct, cantidad_fraccion")
      .eq("id_producto", id_producto_padre).single();
    if (ePadre || !padre) return err("Producto padre no encontrado", 404);
    // Químicos: el contenido del padre y las presentaciones están en litros.
    if (esQuimico(padre.categoria) && !/litro/i.test(String(padre.tipo_fraccion ?? ""))) return err("Químicos: la unidad del producto padre debe ser litro (contenido en litros)");

    // Una sola definición para padres e hijos: costo_base = costo LIMPIO (sin descuento, IVA ni percepciones) y
    // precios.costo_unitario = Total Y (costo base − descuento + IVA + percepciones). El hijo hereda las condiciones del padre:
    //   costo_base del hijo = costo_base del padre / contenido × n  ·  Total Y del hijo = calcular() sobre ese costo base.
    const { data: mg } = await sb.from("margenes_categoria").select("categoria,presentacion,margen");
    const { costo_base: xHijo, total: costo } = costosHijo(padre, padre.cantidad_fraccion, fraccion.cantidad);
    const mh = margenSugerido(mg ?? [], { categoria: padre.categoria, es_fraccion: true, tipo_fraccion: padre.tipo_fraccion, cantidad_fraccion: fraccion.cantidad });
    // Químicos: al final del precio se suma el Total Y actual del envase (sin margen extra ni impuestos de nuevo). Solo altas nuevas.
    // Presentación de 5 L: bidón; el resto: la botella más cara de 250 cc / 500 cc / 1 L (envaseDe).
    let envaseY = 0;
    if (esQuimico(padre.categoria)) {
      const { data: pe } = await sb.from("precios").select("id_producto, costo_unitario").in("id_producto", IDS_ENVASES);
      envaseY = envaseDe(padre.categoria, fraccion.cantidad, Object.fromEntries((pe ?? []).map((x) => [x.id_producto, Number(x.costo_unitario) || 0])));
    }
    const precioSinEnvase = mh != null ? precioConMargen(costo, mh) : 0;
    // Un solo redondeo a la centena, solo del precio público: costo × (1 + margen) + envase, sin redondear antes.
    const precioPublico = mh != null ? (envaseY > 0 ? aCentena(costo * (1 + mh / 100) + envaseY) : precioSinEnvase) : fraccion.precioPublico;
    // La reventa es el 93 % del precio público (que ya incluye el envase), a la centena.
    const precioReventa = mh != null ? precioReventaCentena(precioPublico, padre.categoria) : fraccion.precioReventa;

    const { data: frac, error: e1 } = await sb.from("productos").insert({
      codigo_interno: Array.from(crypto.getRandomValues(new Uint8Array(4))).map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(""),
      nombre: fraccion.nombre.trim(), marca: padre.marca, categoria: padre.categoria,
      es_fraccion: true, tipo_fraccion: padre.tipo_fraccion, cantidad_fraccion: fraccion.cantidad, id_producto_padre,
      costo_base: xHijo > 0 ? xHijo : null, // costo LIMPIO (nunca el Total Y)
      stock_minimo: 0, estado: padre.estado, visible_web: padre.visible_web,
      tiene_iva: padre.tiene_iva, iva_pct: ivaDeProducto(padre), descuento_pct: Number(padre.descuento_pct) || 0,
      percepcion_pct: padre.percepcion_pct, retencion_pct: padre.retencion_pct,
      imagen_url: padre.imagen_url ?? null, // la foto de la presentación es la del padre (se copia del servidor, no la sube el usuario)
      usuario_actualizacion: user.email,
    }).select("id_producto").single();
    if (e1 || !frac) return err(e1?.message ?? "Error al crear la fracción", 500);

    const e2 = await guardarPrecios(sb, puede, frac.id_producto,
      { costo_unitario: costo, precio_publico: precioPublico, precio_reventa: precioReventa });
    if (e2) { await sb.from("productos").delete().eq("id_producto", frac.id_producto); return err(e2.message, 500); }
    return NextResponse.json({ ok: true, id_producto: frac.id_producto, costo, totalHijo: costo });
  }

  // ── Modo 1: producto ────────────────────────────────────────────────────────
  const { producto: p, precios, id_item } = body;
  if (!p || !precios) return err("Datos incompletos");
  if (!p.codigo_interno?.trim() || !p.nombre?.trim() || !p.categoria) return err("Faltan código, nombre o categoría");
  const stock = Number(p.stock_actual) || 0;
  // IVA Sí/No: con Sí la alícuota es obligatoria (10,5 / 21 / 27); con No vale 0. Sin iva_pct (clientes viejos) se mantiene 21.
  const ivaAlta = !p.tiene_iva ? 0 : p.iva_pct == null ? 21 : Number(p.iva_pct);
  if (p.tiene_iva && !(ALICUOTAS_IVA as readonly number[]).includes(ivaAlta)) return err("IVA en Sí: la alícuota debe ser 10,5, 21 o 27");

  const fila: Database["public"]["Tables"]["productos"]["Insert"] = {
    codigo_interno: p.codigo_interno.trim(), nombre: p.nombre.trim(), marca: p.marca || null, categoria: p.categoria,
    codigo_ean: p.codigo_ean?.trim() || null,
    es_fraccion: false, tipo_fraccion: p.tipo_fraccion || null, cantidad_fraccion: p.cantidad_fraccion || null,
    tiene_iva: p.tiene_iva, iva_pct: ivaAlta, descripcion: p.descripcion || null, stock_actual: stock, usuario_actualizacion: user.email,
  };
  if (puede("productos.costos")) Object.assign(fila, { costo_base: Number(p.costo_base) > 0 ? Number(p.costo_base) : null, percepcion_pct: Number(p.percepcion_pct) || 0, retencion_pct: Number(p.retencion_pct) || 0, descuento_pct: Number(p.descuento_pct) || 0 });
  if (puede("productos.stock")) fila.stock_minimo = Number(p.stock_minimo) || 0;
  if (puede("productos.publicar")) Object.assign(fila, { estado: p.estado || "ACTIVO", visible_web: !!p.visible_web });
  if (puede("productos.imagen") && p.imagen_url) fila.imagen_url = p.imagen_url;
  // Sección (columna de 20261118_producto_seccion): misma regla que la grilla, casillero Datos.
  if (puede("productos.datos") && p.seccion?.trim()) (fila as Record<string, unknown>).seccion = p.seccion.trim();
  // Proveedor (columna de 20261128_producto_id_proveedor). Si Ly todavía no corrió la migración, se guarda sin él.
  const idProveedor = Number(p.id_proveedor) > 0 ? Number(p.id_proveedor) : null;
  const conProveedor = puede("productos.datos") && idProveedor != null;
  if (conProveedor) (fila as Record<string, unknown>).id_proveedor = idProveedor;
  // Con el costo real cargado, el precio deja de ser "de referencia".
  if (puede("productos.costos") && precios.costo_unitario > 0) fila.precio_referencia = false;

  let { data: prod, error: e1 } = await sb.from("productos").insert(fila).select("id_producto").single();
  if (e1 && conProveedor &&(e1.code === "42703" || e1.code === "PGRST204") && /id_proveedor/.test(e1.message)) {
    delete (fila as Record<string, unknown>).id_proveedor;
    ({ data: prod, error: e1 } = await sb.from("productos").insert(fila).select("id_producto").single());
  }
  if (e1 || !prod) return err(e1?.message ?? "Error al insertar el producto", 500);

  // Criterio (b): precios.costo_unitario = Total Y calculado acá con la misma fórmula que importar-lista; sin costo base se usa el valor informado.
  const costoY = puede("productos.costos") ? totalYAlta({ costo_base: fila.costo_base, descuento_pct: fila.descuento_pct, iva_pct: ivaAlta, percepcion_pct: fila.percepcion_pct, retencion_pct: fila.retencion_pct }, precios.costo_unitario) : precios.costo_unitario;
  const e2 = await guardarPrecios(sb, puede, prod.id_producto, { ...precios, costo_unitario: costoY });
  if (e2) { await sb.from("productos").delete().eq("id_producto", prod.id_producto); return err(e2.message, 500); }

  if (stock > 0) {
    await sb.from("movimientos_stock").insert({
      id_producto: prod.id_producto, tipo_movimiento: "ENTRADA", cantidad: stock, stock_resultante: stock,
      origen: "ALTA_PRODUCTO", usuario_responsable: user.email ?? "panel",
    });
  }
  if (id_item) {
    // Misma lógica que Vincular (alias, propagación y stock si el comprobante está aprobado).
    const v = await vincularRenglon(sb, { id_item, id_producto: prod.id_producto, usuario: user.email ?? undefined });
    if (!v.ok) return NextResponse.json({ ok: true, id_producto: prod.id_producto, aviso: `Producto creado, pero no se vinculó el renglón: ${v.error}` });
  }
  return NextResponse.json({ ok: true, id_producto: prod.id_producto });
}
