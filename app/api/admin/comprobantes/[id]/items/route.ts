import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// PUT: vincular o desvincular un ítem con un producto
// Body: { id_item: number, id_producto: number | null }
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const idComp = parseInt(id);
    if (!idComp) return NextResponse.json({ error: 'Comprobante inválido' }, { status: 400 });

    const body = await request.json();
    const { id_item, id_producto } = body;
    if (!id_item) return NextResponse.json({ error: 'id_item requerido' }, { status: 400 });

    const nuevoEstado = id_producto ? 'COINCIDENCIA' : 'PENDIENTE';

    // Vincular o desvincular el ítem, y también crear alias si hay producto
    const { data: item, error: itemErr } = await supabase
      .from('items_compra')
      .update({ id_producto: id_producto ?? null, estado_coincidencia: nuevoEstado })
      .eq('id_item', id_item)
      .eq('id_comprobante', idComp)
      .select('id_item,id_producto,descripcion_original,estado_coincidencia')
      .single();

    if (itemErr) throw itemErr;
    if (!item) return NextResponse.json({ error: 'Ítem no encontrado' }, { status: 404 });

    // Si se vinculó, también intentar crear alias_producto_proveedor (si no existe)
    if (id_producto) {
      const { data: comp } = await supabase
        .from('comprobantes_compra')
        .select('id_proveedor')
        .eq('id_comprobante', idComp)
        .single();

      if (comp?.id_proveedor) {
        await supabase
          .from('alias_producto_proveedor')
          .upsert(
            { descripcion_original: item.descripcion_original, id_producto, id_proveedor: comp.id_proveedor },
            { onConflict: 'descripcion_original,id_proveedor', ignoreDuplicates: true }
          );
      }
    }

    return NextResponse.json({ ok: true, item });
  } catch (error) {
    console.error('Error vinculando ítem:', error);
    return NextResponse.json({ error: 'Error al vincular ítem' }, { status: 500 });
  }
}
