import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { costoConImpuestos, margenDe } from "@/lib/reglas-precios";

// POST /api/stock/nuevo
// Modo 1 — producto base: { producto, precios, id_item? }
// Modo 2 — fracción: { fraccion, id_fraccion_temp, id_producto_padre }
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const body = await req.json().catch(() => ({})) as {
    // Modo 1
    producto?: {
      codigo_interno: string;
      nombre: string;
      marca?: string | null;
      categoria: string;
      es_fraccion: boolean;
      tipo_fraccion?: string | null;
      cantidad_fraccion?: number | null;
      stock_minimo: number;
      stock_actual?: number;
      estado: string;
      visible_web: boolean;
      tiene_iva: boolean;
      descripcion?: string | null;
    };
    precios?: {
      costo_unitario: number;
      margen_publico: number;
      precio_publico: number;
      margen_reventa: number;
      precio_reventa: number;
    };
    id_item?: number | null;
    // Modo 2
    fraccion?: {
      nombre: string;
      cantidad: number;
      costo: number;
      precioPublico: number;
      precioReventa: number;
    };
    id_fraccion_temp?: string; // solo para trazabilidad
    id_producto_padre?: number;
  };

  // ── MODO 2: crear fracción ──────────────────────────────────────────────────
  if (body.fraccion) {
    const { fraccion, id_producto_padre } = body;
    if (!fraccion || !id_producto_padre) {
      return NextResponse.json({ error: "Datos de fracción incompletos" }, { status: 400 });
    }

    // Leer parent para heredar categoria, marca, etc.
    const { data: padre } = await sb
      .from("productos")
      .select("categoria, marca, tiene_iva, percepcion_pct, retencion_pct, tipo_fraccion, estado, visible_web, nombre")
      .eq("id_producto", id_producto_padre)
      .single();

    if (!padre) return NextResponse.json({ error: "Producto padre no encontrado" }, { status: 404 });

    const codigoFrac = Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map((b: number) => b.toString(16).padStart(2, "0").toUpperCase())
      .join("");

    // Márgenes sobre el costo con IVA + percepción + retención del padre (lib/reglas-precios.ts).
    const costoFrac = fraccion.costo;
    const base = costoFrac ? costoConImpuestos(costoFrac, padre) : 0;
    const margenPublico = base && fraccion.precioPublico ? margenDe(fraccion.precioPublico, base) : 0;
    const margenReventa = base && fraccion.precioReventa ? margenDe(fraccion.precioReventa, base) : 0;

    const { data: frac, error: errFrac } = await sb
      .from("productos")
      .insert({
        codigo_interno: codigoFrac,
        nombre: fraccion.nombre,
        marca: padre.marca,
        categoria: padre.categoria,
        es_fraccion: true,
        tipo_fraccion: padre.tipo_fraccion,
        cantidad_fraccion: fraccion.cantidad,
        id_producto_padre,
        stock_minimo: 0,
        estado: padre.estado,
        visible_web: padre.visible_web,
        tiene_iva: padre.tiene_iva,
        percepcion_pct: padre.percepcion_pct,
        retencion_pct: padre.retencion_pct,
        usuario_actualizacion: user.email,
      })
      .select("id_producto")
      .single();

    if (errFrac || !frac) return NextResponse.json({ error: errFrac?.message ?? "Error al crear fracción" }, { status: 500 });

    const { error: errPFrac } = await sb.from("precios").insert({
      id_producto: frac.id_producto,
      costo_unitario: costoFrac,
      margen_publico: Number(margenPublico.toFixed(2)),
      precio_publico: fraccion.precioPublico,
      margen_reventa: Number(margenReventa.toFixed(2)),
      precio_reventa: fraccion.precioReventa,
    });

    if (errPFrac) {
      await sb.from("productos").delete().eq("id_producto", frac.id_producto);
      return NextResponse.json({ error: errPFrac.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id_producto: frac.id_producto });
  }

  // ── MODO 1: crear producto base ─────────────────────────────────────────────
  const { producto, precios, id_item } = body;
  if (!producto || !precios) return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });

  const { data: prod, error: errProd } = await sb
    .from("productos")
    .insert({ ...producto, usuario_actualizacion: user.email })
    .select("id_producto")
    .single();

  if (errProd || !prod) return NextResponse.json({ error: errProd?.message ?? "Error al insertar producto" }, { status: 500 });

  const { error: errPrecio } = await sb.from("precios").insert({
    id_producto: prod.id_producto,
    ...precios,
  });

  if (errPrecio) {
    await sb.from("productos").delete().eq("id_producto", prod.id_producto);
    return NextResponse.json({ error: errPrecio.message }, { status: 500 });
  }

  if (id_item) {
    await sb
      .from("items_compra")
      .update({ id_producto: prod.id_producto, estado_coincidencia: "MANUAL" })
      .eq("id_item", id_item);
  }

  return NextResponse.json({ ok: true, id_producto: prod.id_producto });
}

// Need crypto for edge runtime
declare const crypto: Crypto;
