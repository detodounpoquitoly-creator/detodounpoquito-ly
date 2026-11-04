import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST: actualizar el costo de un producto desde un ítem del comprobante
// Body: { id_item: number, nuevo_precio: number }
// Actualiza precios.costo_unitario y registra en historial_costos (mismo formato que aplicar_costos_comprobantes).
// historial_costos_producto solo se escribe si el producto tiene alias con el proveedor (FK compuesta).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol, nombre } = await usuarioActual();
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

    // 1) Historial primero (historial_costos, origen_cambio varchar(50)): si falla, no se toca precios.
    const { data: hist, error: histErr } = await supabase
      .from('historial_costos')
      .insert({
        id_producto: item.id_producto,
        costo_anterior: costoActual,
        costo_nuevo: precio,
        origen_cambio: `COMPRA ${comp.numero_comprobante ?? idComp}`.slice(0, 50),
        usuario_responsable: nombre ?? user.email ?? 'desconocido',
      })
      .select('id_historial')
      .single();
    if (histErr) throw histErr;

    // 2) Precio (upsert por id_producto). Si falla, se borra la fila de historial para no dejar un registro falso.
    const { error: precioErr } = await supabase
      .from('precios')
      .upsert({ id_producto: item.id_producto, costo_unitario: precio, fecha_actualizacion: new Date().toISOString() }, { onConflict: 'id_producto' });
    if (precioErr) {
      await supabase.from('historial_costos').delete().eq('id_historial', hist.id_historial);
      throw precioErr;
    }

    // 3) Historial por proveedor: solo si existe el alias producto-proveedor (si no, la FK lo rechaza).
    const { data: alias } = await supabase
      .from('alias_producto_proveedor')
      .select('id_alias')
      .eq('id_producto', item.id_producto)
      .eq('id_proveedor', comp.id_proveedor)
      .maybeSingle();
    if (alias) {
      const { error: hpErr } = await supabase
        .from('historial_costos_producto')
        .upsert({
          id_producto: item.id_producto,
          id_proveedor: comp.id_proveedor,
          precio_unitario: precio,
          fecha_documento: comp.fecha_comprobante,
          tipo_fuente: 'comprobante',
          numero_documento: comp.numero_comprobante,
          cantidad_unitaria: Number(item.cantidad),
        }, { onConflict: 'id_producto,id_proveedor,precio_unitario,fecha_documento', ignoreDuplicates: true });
      if (hpErr) console.error('historial_costos_producto (no fatal):', hpErr);
    }

    return NextResponse.json({ ok: true, id_producto: item.id_producto, nuevo_precio: precio });
  } catch (error) {
    console.error('Error actualizando costo:', error);
    return NextResponse.json({ error: 'Error al actualizar costo' }, { status: 500 });
  }
}
