import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { costoXDeRenglon } from '@/lib/costo-renglon';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// GET: comprobante completo con ítems, nombre de producto y costo actual
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const idComp = parseInt(id);
    if (!idComp) return NextResponse.json({ error: 'Comprobante inválido' }, { status: 400 });

    const [comp, items] = await Promise.all([
      supabase
        .from('comprobantes_compra')
        .select('id_comprobante,id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,subtotal,total_iva,total_percepciones,total_comprobante,estado,imputa_cta_cte,imputa_stock,nota_revision')
        .eq('id_comprobante', idComp)
        .single(),
      supabase
        .from('items_compra')
        .select('id_item,id_producto,codigo_proveedor,descripcion_original,cantidad,precio_unitario,descuento_pct,importe_total,estado_coincidencia,factor_unidad,accion')
        .eq('id_comprobante', idComp)
        .order('id_item'),
    ]);

    if (comp.error?.code === 'PGRST116' || (!comp.error && !comp.data)) {
      return NextResponse.json({ error: 'Comprobante no encontrado' }, { status: 404 });
    }
    if (comp.error) throw comp.error;
    if (items.error) throw items.error;

    // Costo actual = X (productos.costo_base, sin descuento ni IVA). Nunca precios.costo_unitario (Total Y).
    const productIds = [...new Set((items.data ?? []).filter(i => i.id_producto).map(i => i.id_producto as number))];
    const productosMap: Record<number, { nombre: string; costo_actual: number | null }> = {};

    if (productIds.length > 0) {
      const prodRes = await supabase.from('productos').select('id_producto,nombre,costo_base').in('id_producto', productIds);
      for (const p of prodRes.data ?? []) {
        const x = Number(p.costo_base);
        productosMap[p.id_producto] = { nombre: p.nombre, costo_actual: x > 0 ? x : null };
      }
    }

    const itemsEnriquecidos = (items.data ?? []).map(item => ({
      ...item,
      nombre_producto: item.id_producto ? (productosMap[item.id_producto]?.nombre ?? null) : null,
      costo_actual: item.id_producto ? (productosMap[item.id_producto]?.costo_actual ?? null) : null,
      // X del renglón (importe ÷ (1 − Dto) ÷ cantidad ÷ factor): el número que aplica el botón Actualizar.
      costo_x: costoXDeRenglon(item),
    }));

    return NextResponse.json({ ...comp.data, items: itemsEnriquecidos });
  } catch (error) {
    console.error('Error obteniendo comprobante:', error);
    return NextResponse.json({ error: 'Error al obtener comprobante' }, { status: 500 });
  }
}

// PUT: editar campos del comprobante (fechas, totales, nota). No aprueba ni aplica efectos:
// aprobar va solo por /api/admin/comprobantes/[id]/aprobar (aprobar_comprobante, paso 3). Los efectos salen de la regla.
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
    if (body.estado !== undefined || body.imputa_cta_cte !== undefined || body.imputa_stock !== undefined) {
      return NextResponse.json({ error: 'El estado y los efectos no se cambian acá: usá Aprobar (los efectos salen de la regla del proveedor).' }, { status: 400 });
    }
    const upd: Record<string, unknown> = {};
    const campos = ['fecha_comprobante','tipo_comprobante','numero_comprobante','subtotal','total_iva','total_percepciones','total_comprobante','nota_revision'] as const;
    for (const c of campos) if (body[c] !== undefined) upd[c] = body[c];
    if (Object.keys(upd).length === 0) return NextResponse.json({ error: 'Nada para guardar' }, { status: 400 });

    const { data: actual, error: errActual } = await supabase
      .from('comprobantes_compra')
      .select('imputa_cta_cte,imputa_stock')
      .eq('id_comprobante', idComp)
      .maybeSingle();
    if (errActual) throw errActual;
    if (!actual) return NextResponse.json({ error: 'Comprobante no encontrado' }, { status: 404 });

    // Solo campos (p_corrige = false): actualizar_comprobante ya no llama a corregir_impacto_comprobante desde la web.
    const { error: errRpc } = await supabase.rpc('actualizar_comprobante', {
      p_id: idComp,
      p_upd: upd,
      p_corrige: false,
      p_cta: actual.imputa_cta_cte,
      p_stock: actual.imputa_stock,
      p_usuario: user.email ?? user.id,
      p_motivo: typeof body.motivo === 'string' ? body.motivo : null,
    });
    if (errRpc) {
      // 23505: número duplicado para el proveedor. P0001: error de negocio levantado por la base (mensaje para el admin).
      if (errRpc.code === '23505') {
        return NextResponse.json({ error: 'Ya existe un comprobante con ese número para este proveedor' }, { status: 409 });
      }
      if (errRpc.code === 'P0001') {
        const status = /inexistente/i.test(errRpc.message) ? 404 : 422;
        return NextResponse.json({ error: errRpc.message }, { status });
      }
      throw errRpc;
    }

    const { data, error } = await supabase
      .from('comprobantes_compra')
      .select('id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,imputa_cta_cte,imputa_stock')
      .eq('id_comprobante', idComp)
      .single();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Comprobante no encontrado' }, { status: 404 });

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error actualizando comprobante:', error);
    return NextResponse.json({ error: 'Error al actualizar comprobante' }, { status: 500 });
  }
}

// DELETE: borra el comprobante, sus ítems y su movimiento de cuenta corriente (ajusta el saldo) y revierte su stock.
// Función borrar_comprobante. El detalle para confirmar sale de ./borrar-previa.
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const idComp = parseInt(id);
    if (!idComp) return NextResponse.json({ error: 'Comprobante inválido' }, { status: 400 });

    const { data, error } = await supabase.rpc('borrar_comprobante', { p_id: idComp, p_usuario: user.email ?? user.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error borrando comprobante:', error);
    return NextResponse.json({ error: 'Error al borrar comprobante' }, { status: 500 });
  }
}
