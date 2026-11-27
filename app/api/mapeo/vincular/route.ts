import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { vincularRenglon } from "@/lib/vincular-renglon";

// POST /api/mapeo/vincular
// body: { id_item: number, id_producto: number | null, guardar_alias: boolean, factor_unidad?: number }
// id_producto null => marcar CREAR_NUEVO
// factor_unidad: unidades del producto por cada unidad del comprobante (pack x12 → 12), para que el costo quede por unidad.
// Al vincular aplica el costo del comprobante (aplicar_costos_comprobantes: solo si sube o no había; si baja, queda
// en el aviso Productos → Costo bajó).
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { data: perfil } = await sb.from("perfiles").select("rol").eq("id", user.id).single();
  if (perfil?.rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const body = await req.json().catch(() => ({})) as {
    id_item?: number;
    id_producto?: number | null;
    guardar_alias?: boolean;
    factor_unidad?: number;
  };
  const { id_item, id_producto } = body; // guardar_alias ya no se usa: el alias se crea siempre, sin pisar.
  const factor = Number(body.factor_unidad);
  if (!id_item) return NextResponse.json({ error: "id_item requerido" }, { status: 400 });

  // Obtener el ítem para saber descripcion y proveedor
  const { data: item } = await sb
    .from("items_compra")
    .select("descripcion_original, id_comprobante")
    .eq("id_item", id_item)
    .single();

  if (!item) return NextResponse.json({ error: "Ítem no encontrado" }, { status: 404 });

  if (id_producto === null || id_producto === undefined) {
    // Marcar como CREAR_NUEVO
    const { error } = await sb
      .from("items_compra")
      .update({ estado_coincidencia: "CREAR_NUEVO", id_producto: null })
      .eq("id_item", id_item);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, accion: "CREAR_NUEVO" });
  }

  // Lógica única de vincular (lib/vincular-renglon.ts): MANUAL, alias sin pisar, propagación y costo solo confirmado.
  const r = await vincularRenglon(sb, {
    id_item, id_producto, usuario: user.email ?? undefined,
    ...(factor > 0 ? { factor_unidad: factor } : {}),
    aplicar_costos: (body as Record<string, unknown>).aplicar_costos === true,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, accion: "MANUAL", propagados: r.propagados, costos_actualizados: r.costos_actualizados, stock: r.stock });
}
