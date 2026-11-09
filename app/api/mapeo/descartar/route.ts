import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// POST /api/mapeo/descartar
// body: { id_item: number }
// Marca como DESCARTADO el ítem y todos los duplicados (misma descripcion_original + id_proveedor)
export async function POST(req: NextRequest) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const { id_item } = await req.json().catch(() => ({})) as { id_item?: number };
  if (!id_item) return NextResponse.json({ error: "id_item requerido" }, { status: 400 });

  // Obtener descripcion_original e id_proveedor del ítem representante
  const { data: ref, error: refErr } = await sb
    .from("items_compra")
    .select("descripcion_original, comprobantes_compra!inner(id_proveedor)")
    .eq("id_item", id_item)
    .single();

  if (refErr || !ref) return NextResponse.json({ error: "Ítem no encontrado" }, { status: 404 });

  const descripcion = ref.descripcion_original;
  const comp = Array.isArray(ref.comprobantes_compra) ? ref.comprobantes_compra[0] : ref.comprobantes_compra;
  const id_proveedor = (comp as { id_proveedor?: number } | null | undefined)?.id_proveedor;

  // El ítem elegido siempre se descarta, esté o no vinculado a un producto.
  // Los duplicados sin vincular del mismo proveedor se descartan además (abajo).
  const { error: repErr } = await sb.from("items_compra").update({ estado_coincidencia: "DESCARTADO" }).eq("id_item", id_item);
  if (repErr) return NextResponse.json({ error: repErr.message }, { status: 500 });

  if (!id_proveedor) {
    // Fallback: descartar solo el ítem
    const { error } = await sb.from("items_compra").update({ estado_coincidencia: "DESCARTADO" }).eq("id_item", id_item);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, descartados: 1 });
  }

  // Descartar todos los ítems con misma descripción + proveedor que aún no estén vinculados
  const { data: descartados, error } = await sb
    .from("items_compra")
    .update({ estado_coincidencia: "DESCARTADO" })
    .eq("descripcion_original", descripcion)
    .is("id_producto", null)
    .in(
      "id_comprobante",
      // subconsulta: comprobantes de ese proveedor
      (await sb
        .from("comprobantes_compra")
        .select("id_comprobante")
        .eq("id_proveedor", id_proveedor)
        .then(({ data }) => (data ?? []).map((c: { id_comprobante: number }) => c.id_comprobante)))
    )
    .select("id_item");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Cuenta el ítem elegido más sus duplicados (sin contarlo dos veces).
  const ids = new Set<number>([id_item, ...((descartados ?? []).map((d: { id_item: number }) => d.id_item))]);
  return NextResponse.json({ ok: true, descartados: ids.size });
}
