import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { costoXDeRenglon, descuentoDeRenglon } from '@/lib/costo-renglon';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST: aplicar el costo de un renglón del comprobante al producto (acción manual del administrador, solo a futuro).
// Body: { id_item: number }  — el costo se toma SIEMPRE del renglón guardado, no de un valor enviado por el cliente.
// Costo base X = importe / (1 − D%) / cantidad / factor, con D = Dto del renglón (lib/costo-renglon.ts):
// sin descuento, sin IVA y sin percepciones, igual que la TABLA DE COMPARACIONES.
// Escribe productos.costo_base y el D% del renglón; el Total Y y los precios los calcula recalcular_producto (única regla).
// El descuento del producto solo cambia si el renglón trae un descuento (D% > 0); con 0 o vacío no se toca.
// No modifica comprobantes, renglones ni filas anteriores de historial_costos: solo agrega una fila nueva.
// La confirmación de sobrescritura ("¿a propósito o sin querer?") la pide la pantalla antes de llamar acá.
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

    const body = await request.json().catch(() => ({}));
    const idItem = Number(body?.id_item);
    if (!Number.isInteger(idItem) || idItem <= 0) return NextResponse.json({ error: 'id_item requerido' }, { status: 400 });

    const { data: item, error: itemErr } = await supabase
      .from('items_compra')
      .select('id_item,id_producto,cantidad,precio_unitario,descuento_pct,importe_total,factor_unidad')
      .eq('id_item', idItem)
      .eq('id_comprobante', idComp)
      .maybeSingle();
    if (itemErr) throw itemErr;
    if (!item) return NextResponse.json({ error: 'Ítem no encontrado' }, { status: 404 });
    if (!item.id_producto) return NextResponse.json({ error: 'El ítem no tiene producto vinculado' }, { status: 400 });

    const { data: comp, error: compErr } = await supabase
      .from('comprobantes_compra')
      .select('id_proveedor,fecha_comprobante,numero_comprobante,tipo_comprobante')
      .eq('id_comprobante', idComp)
      .maybeSingle();
    if (compErr) throw compErr;
    if (!comp) return NextResponse.json({ error: 'Comprobante no encontrado' }, { status: 404 });
    if (String(comp.tipo_comprobante).toUpperCase().startsWith('NOTA_')) {
      return NextResponse.json({ error: 'Las notas no actualizan costos' }, { status: 400 });
    }

    const x = costoXDeRenglon(item);
    if (!(x > 0)) return NextResponse.json({ error: 'El renglón no tiene un costo válido' }, { status: 400 });
    const dReal = descuentoDeRenglon(item);
    const nuevoDesc = dReal > 0 && dReal < 90 ? Math.round(dReal * 100) / 100 : null;

    const { data: prod, error: prodErr } = await supabase
      .from('productos').select('costo_base,descuento_pct').eq('id_producto', item.id_producto).maybeSingle();
    if (prodErr) throw prodErr;
    if (!prod) return NextResponse.json({ error: 'Producto inexistente' }, { status: 404 });
    const anterior = Number(prod.costo_base) || 0;
    if (Math.abs(anterior - x) < 0.005 && (nuevoDesc == null || Number(prod.descuento_pct) === nuevoDesc)) {
      return NextResponse.json({ ok: true, sin_cambios: true, id_producto: item.id_producto, costo_base: x });
    }

    const cambios: Record<string, number> = { costo_base: x };
    if (nuevoDesc != null) cambios.descuento_pct = nuevoDesc;
    const { error: upErr } = await supabase.from('productos').update(cambios).eq('id_producto', item.id_producto);
    if (upErr) throw upErr;
    const { error: recErr } = await supabase.rpc('recalcular_producto', { p_id: item.id_producto });
    if (recErr) throw recErr;

    const { error: histErr } = await supabase.from('historial_costos').insert({
      id_producto: item.id_producto,
      costo_anterior: anterior,
      costo_nuevo: x,
      origen_cambio: `COMPRA ${comp.numero_comprobante ?? idComp}`.slice(0, 50),
      usuario_responsable: nombre ?? user.email ?? 'desconocido',
    });
    if (histErr) console.error('historial_costos (el costo ya se aplicó):', histErr);

    // Historial por proveedor: solo si existe el alias producto-proveedor (si no, la FK lo rechaza).
    const { data: alias } = await supabase
      .from('alias_producto_proveedor').select('id_alias')
      .eq('id_producto', item.id_producto).eq('id_proveedor', comp.id_proveedor).maybeSingle();
    if (alias) {
      const { error: hpErr } = await supabase.from('historial_costos_producto').upsert({
        id_producto: item.id_producto,
        id_proveedor: comp.id_proveedor,
        precio_unitario: x,
        fecha_documento: comp.fecha_comprobante,
        tipo_fuente: 'comprobante',
        numero_documento: comp.numero_comprobante,
        cantidad_unitaria: Number(item.cantidad),
      }, { onConflict: 'id_producto,id_proveedor,precio_unitario,fecha_documento', ignoreDuplicates: true });
      if (hpErr) console.error('historial_costos_producto (no fatal):', hpErr);
    }

    return NextResponse.json({ ok: true, id_producto: item.id_producto, costo_base: x, descuento_pct: nuevoDesc });
  } catch (error) {
    console.error('Error actualizando costo:', error);
    return NextResponse.json({ error: 'Error al actualizar costo' }, { status: 500 });
  }
}
