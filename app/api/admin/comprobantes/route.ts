import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Tipos cuyo movimiento en cta_cte es DEBITO (suma deuda) si es_custom=false.
// Para custom, viene movimiento en el body.
const TIPOS_DEBITO = ['FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B'];

type ItemInput = {
  id_producto: number;
  descripcion?: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct?: number;
  actualizar_costo?: boolean; // si debe actualizar precios tabla
};

// POST: crear nuevo comprobante con ítems, stock, cta_cte y costos opcionales
export async function POST(request: NextRequest) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador' && rol !== 'vendedor') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const body = await request.json();
    const {
      id_proveedor,
      tipo_comprobante,
      movimiento_tipo, // 'debe' | 'haber' | 'neutral' — viene del frontend
      numero_comprobante,
      fecha_comprobante,
      subtotal,
      total_iva,
      total_percepciones,
      total_comprobante,
      imputa_cta_cte,
      imputa_stock,
      items,
    }: {
      id_proveedor: number;
      tipo_comprobante: string;
      movimiento_tipo: 'debe' | 'haber' | 'neutral';
      numero_comprobante: string;
      fecha_comprobante: string;
      subtotal?: number;
      total_iva?: number;
      total_percepciones?: number;
      total_comprobante: number;
      imputa_cta_cte: boolean;
      imputa_stock: boolean;
      items?: ItemInput[];
    } = body;

    // Validaciones básicas
    if (!id_proveedor || !tipo_comprobante || !numero_comprobante || !fecha_comprobante || total_comprobante == null) {
      return NextResponse.json({ error: 'Faltan campos obligatorios' }, { status: 400 });
    }
    if (imputa_stock && (!items || items.length === 0)) {
      return NextResponse.json({ error: 'Se requieren ítems cuando imputa stock' }, { status: 400 });
    }

    // 1. Crear el comprobante
    const { data: comp, error: compErr } = await supabase
      .from('comprobantes_compra')
      .insert({
        id_proveedor,
        tipo_comprobante,
        numero_comprobante,
        fecha_comprobante,
        subtotal: subtotal ?? 0,
        total_iva: total_iva ?? 0,
        total_percepciones: total_percepciones ?? 0,
        total_comprobante,
        imputa_cta_cte: !!imputa_cta_cte,
        imputa_stock: !!imputa_stock,
        estado: 'PENDIENTE',
      })
      .select('id_comprobante')
      .single();

    if (compErr) {
      if (compErr.code === '23505') {
        return NextResponse.json({ error: 'Ya existe un comprobante con ese número para este proveedor' }, { status: 409 });
      }
      throw compErr;
    }
    const id_comprobante = comp.id_comprobante as number;

    const costos_actualizados: { id_producto: number; precio_anterior: number | null; precio_nuevo: number }[] = [];

    // 2. Procesar ítems
    if (items && items.length > 0) {
      const itemsInsert = items.map((it) => ({
        id_comprobante,
        id_producto: it.id_producto || null,
        descripcion_original: it.descripcion ?? '',
        cantidad: it.cantidad,
        precio_unitario: it.precio_unitario,
        descuento_pct: it.descuento_pct ?? 0,
        importe_total: Math.round(it.cantidad * it.precio_unitario * (1 - (it.descuento_pct ?? 0) / 100) * 100) / 100,
        estado_coincidencia: it.id_producto ? 'COINCIDENCIA' : 'PENDIENTE',
        accion: imputa_stock ? 'INGRESO' : null,
      }));

      const { error: itemsErr } = await supabase.from('items_compra').insert(itemsInsert);
      if (itemsErr) throw itemsErr;

      // 3. Stock (si imputa_stock) — UPDATE directo por producto
      if (imputa_stock) {
        for (const it of items) {
          if (!it.id_producto) continue;
          const { data: prod } = await supabase
            .from('productos')
            .select('stock_actual')
            .eq('id_producto', it.id_producto)
            .single();
          if (prod != null) {
            await supabase
              .from('productos')
              .update({ stock_actual: Number(prod.stock_actual) + Number(it.cantidad) })
              .eq('id_producto', it.id_producto);
          }
        }
      }

      // 4. Costos (si algún ítem tiene actualizar_costo = true)
      const itemsConCosto = items.filter((it) => it.actualizar_costo && it.id_producto);
      for (const it of itemsConCosto) {
        // Precio anterior
        const { data: precioActual } = await supabase
          .from('precios')
          .select('costo_unitario')
          .eq('id_producto', it.id_producto)
          .single();

        const precio_anterior = precioActual?.costo_unitario ?? null;

        // Upsert precios
        await supabase
          .from('precios')
          .upsert(
            { id_producto: it.id_producto, costo_unitario: it.precio_unitario, fecha_actualizacion: new Date().toISOString() },
            { onConflict: 'id_producto' }
          );

        // Historial
        await supabase.from('historial_costos_producto').insert({
          id_producto: it.id_producto,
          id_proveedor,
          precio_unitario: it.precio_unitario,
          fecha_documento: fecha_comprobante,
          tipo_fuente: 'comprobante',
          numero_documento: numero_comprobante,
          cantidad_unitaria: it.cantidad,
        });

        costos_actualizados.push({
          id_producto: it.id_producto!,
          precio_anterior,
          precio_nuevo: it.precio_unitario,
        });
      }
    }

    // 5. Cuenta corriente (si imputa_cta_cte)
    if (imputa_cta_cte) {
      // Determinar si es DEBITO o CREDITO
      const esDebe = movimiento_tipo === 'debe' || TIPOS_DEBITO.includes(tipo_comprobante);
      const tipoMov = esDebe ? 'DEBITO' : 'CREDITO';

      const label = tipo_comprobante.replace(/_/g, ' ').replace('NOTA CREDITO', 'Nota de Crédito').replace('FACTURA', 'Factura');

      const { error: movErr } = await supabase.from('movimientos_cuenta_proveedor').insert({
        id_proveedor,
        tipo: tipoMov,
        importe: total_comprobante,
        referencia_id: numero_comprobante,
        concepto: `${label} ${numero_comprobante}`,
        fecha_operacion: fecha_comprobante,
        id_comprobante_ref: id_comprobante,
      });
      if (movErr) {
        // Si la columna id_comprobante_ref no existe, insertar sin ella
        await supabase.from('movimientos_cuenta_proveedor').insert({
          id_proveedor,
          tipo: tipoMov,
          importe: total_comprobante,
          referencia_id: numero_comprobante,
          concepto: `${label} ${numero_comprobante}`,
          fecha_operacion: fecha_comprobante,
        });
      }

      // Actualizar saldo en cuentas_proveedor
      const { data: ctaActual } = await supabase
        .from('cuentas_proveedor')
        .select('saldo_deuda')
        .eq('id_proveedor', id_proveedor)
        .single();

      const saldoActual = Number(ctaActual?.saldo_deuda ?? 0);
      const nuevoSaldo = esDebe
        ? Math.round((saldoActual + total_comprobante) * 100) / 100
        : Math.round((saldoActual - total_comprobante) * 100) / 100;

      await supabase
        .from('cuentas_proveedor')
        .upsert({ id_proveedor, saldo_deuda: nuevoSaldo }, { onConflict: 'id_proveedor' });
    }

    return NextResponse.json({ ok: true, id_comprobante, costos_actualizados }, { status: 201 });
  } catch (error) {
    console.error('Error creando comprobante:', error);
    return NextResponse.json({ error: 'Error al crear el comprobante' }, { status: 500 });
  }
}

// GET: lista de comprobantes con filtros opcionales
export async function GET(request: NextRequest) {
  try {
    const { user } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const sp = request.nextUrl.searchParams;
    const idProv = sp.get('id_proveedor');
    const tipo = sp.get('tipo');
    const desde = sp.get('desde');
    const hasta = sp.get('hasta');
    const limit = Math.min(parseInt(sp.get('limit') ?? '100'), 500);

    let q = supabase
      .from('comprobantes_compra')
      .select('id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,imputa_cta_cte,imputa_stock,estado,proveedores(id_proveedor,razon_social)')
      .order('fecha_comprobante', { ascending: false })
      .order('id_comprobante', { ascending: false })
      .limit(limit);

    if (idProv) q = q.eq('id_proveedor', parseInt(idProv));
    if (tipo) q = q.eq('tipo_comprobante', tipo);
    if (desde) q = q.gte('fecha_comprobante', desde);
    if (hasta) q = q.lte('fecha_comprobante', hasta);

    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json(data ?? []);
  } catch (error) {
    console.error('Error listando comprobantes:', error);
    return NextResponse.json({ error: 'Error al listar comprobantes' }, { status: 500 });
  }
}
