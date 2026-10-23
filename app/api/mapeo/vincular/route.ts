import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// POST /api/mapeo/vincular
// body: { id_item: number, id_producto: number | null, guardar_alias: boolean }
// id_producto null => marcar CREAR_NUEVO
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
  };
  const { id_item, id_producto, guardar_alias } = body;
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

  // Obtener proveedor del comprobante (necesario para alias y propagación)
  const { data: comp } = await sb
    .from("comprobantes_compra")
    .select("id_proveedor")
    .eq("id_comprobante", item.id_comprobante)
    .single();

  // Vincular el ítem individual
  const { error: errUpdate } = await sb
    .from("items_compra")
    .update({ id_producto, estado_coincidencia: "MANUAL" })
    .eq("id_item", id_item);
  if (errUpdate) return NextResponse.json({ error: errUpdate.message }, { status: 500 });

  let propagados = 0;

  if (guardar_alias && item.descripcion_original && comp?.id_proveedor) {
    // Upsert alias
    await sb.from("alias_producto_proveedor").upsert(
      {
        id_proveedor: comp.id_proveedor,
        descripcion_original: item.descripcion_original,
        id_producto,
        usuario_responsable: user.email,
      },
      { onConflict: "id_proveedor,descripcion_original" }
    );

    // Propagar a todos los ítems duplicados sin vincular del mismo proveedor+descripción
    const { data: propagacion } = await sb.rpc("vincular_duplicados", {
      p_id_proveedor: comp.id_proveedor,
      p_descripcion: item.descripcion_original,
      p_id_producto: id_producto,
      p_excluir_item: id_item,
    });
    propagados = propagacion ?? 0;
  }

  return NextResponse.json({ ok: true, accion: "MANUAL", propagados });
}
