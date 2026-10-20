import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// POST /api/stock/nuevo
// body: { producto, precios, id_item? }
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const body = await req.json().catch(() => ({})) as {
    producto?: {
      codigo_interno: string;
      nombre: string;
      marca?: string;
      categoria: string;
      es_fraccion: boolean;
      tipo_fraccion?: string | null;
      stock_minimo: number;
      estado: string;
      visible_web: boolean;
      tiene_iva: boolean;
      descripcion?: string;
    };
    precios?: {
      costo_unitario: number;
      margen_publico: number;
      precio_publico: number;
      margen_reventa: number;
      precio_reventa: number;
    };
    id_item?: number;
  };

  const { producto, precios, id_item } = body;
  if (!producto || !precios) return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });

  // 1. Insertar producto
  const { data: prod, error: errProd } = await sb
    .from("productos")
    .insert({
      ...producto,
      usuario_actualizacion: user.email,
    })
    .select("id_producto")
    .single();

  if (errProd || !prod) return NextResponse.json({ error: errProd?.message ?? "Error al insertar producto" }, { status: 500 });

  // 2. Insertar precios
  const { error: errPrecio } = await sb.from("precios").insert({
    id_producto: prod.id_producto,
    ...precios,
  });

  if (errPrecio) {
    // Rollback: eliminar el producto recién insertado
    await sb.from("productos").delete().eq("id_producto", prod.id_producto);
    return NextResponse.json({ error: errPrecio.message }, { status: 500 });
  }

  // 3. Vincular ítem si se pasó
  if (id_item) {
    await sb
      .from("items_compra")
      .update({ id_producto: prod.id_producto, estado_coincidencia: "MANUAL" })
      .eq("id_item", id_item);
  }

  return NextResponse.json({ ok: true, id_producto: prod.id_producto });
}
