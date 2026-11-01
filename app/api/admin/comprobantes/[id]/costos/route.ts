import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST: actualizar el costo de un producto desde un ítem del comprobante
// Body: { id_item: number, nuevo_precio: number }
// Actualiza precios.costo_unitario y agrega a historial_costos_producto
export async function POST(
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
    const { id_item, nuevo_precio } = body;
    if (!id_item || nuevo_precio == null) return NextResponse.json({ error: 'id_item y nuevo_precio requeridos' }, { status: 400 });
    const precio = Number(nuevo_precio);
    if (isNaN(precio) || precio <= 0) return NextResponse.json({ error: 'Precio inválido' }, { status: 400 });

    // Obtener datos del ítem y el comprobante
    const { data: item, error: itemErr } = await supabase
      .from('items_compra')
      .select('id_item,id_producto,cantidad,precio_unitario,descripcion_original')
      .eq('id_item', id_item)
      .eq('id_comprobante', idComp)
      .single();

    if (itemErr) throw itemErr;
    if (!item) return NextResponse.json({ error: 'Ítem no encontrado' }, { status: 404 });
    if (!item.id_producto) return NextResponse.json({ error: 'El ítem no tiene producto vinculado' }, { status: 400 });

    const { data: comp, error: compErr } = await supabase
      .from('comprobantes_compra')
      .select('id_proveedor,fecha_comprobante,numero_comprobante,tipo_comprobante')
      .eq('id_comprobante', idComp)
      .single();

    if (compErr) throw compErr;
    if (!comp) return NextResponse.json({ error: 'Comprobante no encontrado' }, { status: 404 });

    // Las bajas no se aplican desde acá: quedan en v_costos_bajaron y se confirman desde Productos (migración 20261024_costos_baja_confirmar).
    const { data: actual, error: actualErr } = await supabase
      .from('precios')
      .select('costo_unitario')
      .eq('id_producto', item.id_producto)
      .maybeSingle();
    if (actualErr) throw actualErr;
    const costoActual = Number(actual?.costo_unitario ?? 0);
    if (costoActual > 0 && precio < costoActual * 0.999) {
      return NextResponse.json(
        { error: 'Es una baja de costo: confirmala desde Productos (filtro "Costo bajó") para que quede registrada.' },
        { status: 409 }
      );
    }

    // Actualizar precios tabla (upsert por id_producto, UNIQUE constraint)
    const { error: precioErr } = await supabase
      .from('precios')
      .upsert({ id_producto: item.id_producto, costo_unitario: precio, fecha_actualizacion: new Date().toISOString() }, { onConflict: 'id_producto' });
    if (precioErr) throw precioErr;

    // Agregar al historial de costos
    const { error: histErr } = await supabase
      .from('historial_costos_producto')
      .insert({
        id_producto: item.id_producto,
        id_proveedor: comp.id_proveedor,
        precio_unitario: precio,
        fecha_documento: comp.fecha_comprobante,
        tipo_fuente: 'comprobante',
        numero_documento: comp.numero_comprobante,
        cantidad_unitaria: Number(item.cantidad),
      });
    if (histErr) throw histErr;

    return NextResponse.json({ ok: true, id_producto: item.id_producto, nuevo_precio: precio });
  } catch (error) {
    console.error('Error actualizando costo:', error);
    return NextResponse.json({ error: 'Error al actualizar costo' }, { status: 500 });
  }
}
