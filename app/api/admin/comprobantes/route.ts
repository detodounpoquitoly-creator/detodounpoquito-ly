import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { labelTipoComprobante, movimientoDeTipo } from '@/lib/tipos-comprobante';
import { recalcularCosto } from '@/lib/recalcular-costo';
import { ivaDeProducto } from '@/lib/calculos-costos';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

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
      retenciones,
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
      retenciones?: number;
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
        retenciones: retenciones ?? 0,
        total_comprobante,
        imputa_cta_cte: !!imputa_cta_cte,
        imputa_stock: !!imputa_stock,
        estado: 'PENDIENTE',
        usuario_responsable: user.email ?? user.id, // columna NOT NULL en la base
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

      // 3. Stock (si imputa_stock): actualiza productos y deja movimiento origen='COMPRA' con referencia = id del comprobante
      //    (misma traza que registrar_compra en schema.sql), para que corregir_impacto_comprobante pueda revertirlo.
      if (imputa_stock) {
        for (const it of items) {
          if (!it.id_producto) continue;
          const { data: prod, error: errProd } = await supabase
            .from('productos')
            .select('stock_actual')
            .eq('id_producto', it.id_producto)
            .single();
          if (errProd) throw errProd;

          const stockResultante = Number(prod.stock_actual) + Number(it.cantidad);
          const { error: errStock } = await supabase
            .from('productos')
            .update({ stock_actual: stockResultante })
            .eq('id_producto', it.id_producto);
          if (errStock) throw errStock;

          const { error: errMovStock } = await supabase.from('movimientos_stock').insert({
            id_producto: it.id_producto,
            tipo_movimiento: 'ENTRADA',
            cantidad: Number(it.cantidad),
            stock_resultante: stockResultante,
            origen: 'COMPRA',
            referencia_id: String(id_comprobante),
            usuario_responsable: user.email ?? user.id,
          });
          if (errMovStock) throw errMovStock;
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

        // Costo: el precio unitario del ítem es el COSTO BASE (limpio). Se escribe por la vía única: productos.costo_base y el Total Y en
        // precios.costo_unitario con las condiciones del producto (descuento, IVA, percepciones); nunca el costo base en costo_unitario.
        const { data: cond } = await supabase.from('productos')
          .select('descuento_pct, iva_pct, tiene_iva, percepcion_pct, retencion_pct').eq('id_producto', it.id_producto).single();
        const rc = await recalcularCosto(supabase, it.id_producto, {
          X: Number(it.precio_unitario) || 0, descPct: Number(cond?.descuento_pct) || 0, ivaPct: ivaDeProducto(cond ?? {}),
          piibbPct: Number(cond?.percepcion_pct) || 0, pivaPct: Number(cond?.retencion_pct) || 0,
        }, user.email ?? user.id);
        if ('error' in rc) throw new Error(rc.error);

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
      // Determinar si es DEBITO o CREDITO (movimiento de la base, o el del catálogo si no vino)
      const esDebe = (movimiento_tipo ?? movimientoDeTipo(tipo_comprobante)) === 'debe';
      const tipoMov = esDebe ? 'DEBITO' : 'CREDITO';

      const label = labelTipoComprobante(tipo_comprobante);

      // Saldo nuevo (se guarda también como saldo_resultante del movimiento, que la base exige NOT NULL)
      const { data: ctaActual, error: errCtaLeer } = await supabase
        .from('cuentas_proveedor')
        .select('saldo_deuda')
        .eq('id_proveedor', id_proveedor)
        .maybeSingle();
      if (errCtaLeer) throw errCtaLeer;

      const saldoActual = Number(ctaActual?.saldo_deuda ?? 0);
      const nuevoSaldo = esDebe
        ? Math.round((saldoActual + total_comprobante) * 100) / 100
        : Math.round((saldoActual - total_comprobante) * 100) / 100;

      // Movimiento de CC: sin id_comprobante_ref (la columna no existe en la base); referencia = número del comprobante
      const { error: movErr } = await supabase.from('movimientos_cuenta_proveedor').insert({
        id_proveedor,
        tipo: tipoMov,
        importe: total_comprobante,
        saldo_resultante: nuevoSaldo,
        referencia_id: numero_comprobante,
        concepto: `${label} ${numero_comprobante}`,
        usuario_responsable: user.email ?? user.id,
        fecha_operacion: fecha_comprobante,
        es_credito: false,
      });
      if (movErr) throw movErr;

      const { error: ctaErr } = await supabase
        .from('cuentas_proveedor')
        .upsert({ id_proveedor, saldo_deuda: nuevoSaldo }, { onConflict: 'id_proveedor' });
      if (ctaErr) throw ctaErr;

      // Traza de aplicación: sin esto corregir_impacto_comprobante no puede revertir la CC después
      const { error: marcaErr } = await supabase
        .from('comprobantes_compra')
        .update({ cta_cte_aplicada_at: new Date().toISOString(), signo_cta_cte: esDebe ? 1 : -1 })
        .eq('id_comprobante', id_comprobante);
      if (marcaErr) throw marcaErr;
    }

    return NextResponse.json({ ok: true, id_comprobante, costos_actualizados }, { status: 201 });
  } catch (error) {
    console.error('Error creando comprobante:', error);
    return NextResponse.json({ error: 'Error al crear el comprobante' }, { status: 500 });
  }
}
export async function GET(request: NextRequest) {
  try {
    const { user } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const sp = request.nextUrl.searchParams;
    const idProv = sp.get('id_proveedor');
    const tipo = sp.get('tipo');
    const desde = sp.get('desde');
    const hasta = sp.get('hasta');
    const limit = Math.min(parseInt(sp.get('limit') ?? '100'), 5000);

    let q = supabase
      .from('comprobantes_compra')
      .select('id_comprobante,id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,total_iva,total_percepciones,retenciones,imputa_cta_cte,imputa_stock,estado,proveedores(id_proveedor,razon_social,condicion_iva)')
      .order('fecha_comprobante', { ascending: false })
      .order('id_comprobante', { ascending: false })
      .limit(limit);

    if (idProv) q = q.eq('id_proveedor', parseInt(idProv));
    if (tipo) q = q.eq('tipo_comprobante', tipo);
    if (desde) q = q.gte('fecha_comprobante', desde);
    if (hasta) q = q.lte('fecha_comprobante', hasta);

    const { data, error } = await q;
    if (error) throw error;

    // Acciones por proveedor + tipo (regla_impacto_proveedor). Sin regla -> null: la UI muestra "Sin regla (a Revisión)".
    const { data: reglas, error: errReglas } = await supabase
      .from('regla_impacto_proveedor')
      .select('id_proveedor,tipo_comprobante,accion_cta_cte,accion_stock');
    if (errReglas) throw errReglas;
    const reglaMap = new Map((reglas ?? []).map((r) => [`${r.id_proveedor}|${r.tipo_comprobante}`, r]));
    const conAcciones = (data ?? []).map((c) => {
      const regla = reglaMap.get(`${c.id_proveedor}|${c.tipo_comprobante}`);
      return {
        ...c,
        accion_cta_cte: regla?.accion_cta_cte ?? null,
        accion_stock: regla?.accion_stock ?? null,
      };
    });
    return NextResponse.json(conAcciones);
  } catch (error) {
    console.error('Error listando comprobantes:', error);
    return NextResponse.json({ error: 'Error al listar comprobantes' }, { status: 500 });
  }
}
