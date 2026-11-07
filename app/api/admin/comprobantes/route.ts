import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { procesarComprobante, type ItemComprobante } from '@/lib/scripts/procesar-comprobante';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type ItemInput = {
  id_producto?: number | null;
  descripcion?: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct?: number;
  actualizar_costo?: boolean; // ya no se usa: los costos los aplica procesarComprobante al aprobar
};

// POST: alta de comprobante. Única vía de escritura: delega en procesarComprobante (duplicados, cuadre,
// aprobación, cuenta corriente, stock y costos). Usa la sesión del administrador porque las RPCs validan auth.uid().
// Los flags imputa_cta_cte / imputa_stock / movimiento_tipo que envía el formulario los calcula el trigger de la base.
export async function POST(request: NextRequest) {
  try {
    const { sb, user, rol, nombre } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const b = await request.json();
    const subtotal = Number(b.subtotal ?? 0);
    const totalIva = Number(b.total_iva ?? 0);
    const totalPerc = Number(b.total_percepciones ?? 0);
    const retenciones = Number(b.retenciones ?? 0);

    const items: ItemComprobante[] = (Array.isArray(b.items) ? (b.items as ItemInput[]) : []).map((it) => {
      const descuento = Number(it.descuento_pct ?? 0);
      const cantidad = Number(it.cantidad);
      const precio = Number(it.precio_unitario);
      return {
        descripcion_original: (it.descripcion ?? '').trim(),
        codigo_proveedor: null,
        cantidad,
        precio_unitario: precio,
        descuento_pct: descuento,
        importe_total: Math.round(cantidad * precio * (1 - descuento / 100) * 100) / 100,
        id_producto: it.id_producto || null,
      };
    });

    const res = await procesarComprobante(sb, {
      id_proveedor: Number(b.id_proveedor),
      tipo_comprobante: String(b.tipo_comprobante ?? ''),
      numero_comprobante: String(b.numero_comprobante ?? ''),
      fecha_comprobante: String(b.fecha_comprobante ?? ''),
      subtotal,
      total_iva: totalIva,
      total_percepciones: totalPerc,
      total_comprobante: Number(b.total_comprobante),
      items,
      usuario_responsable: nombre || user.email || 'admin',
    }, {
      // Por defecto se aprueba y aplica, como hacía esta ruta. Con aprobar: false queda CARGADO.
      aprobar: b.aprobar !== false,
      lectorIngresos: supabaseAdmin(),
    });

    const fallo = ['invalido', 'sin_permiso', 'duplicado', 'error'].includes(res.estado);
    if (fallo) {
      const status = { invalido: 400, sin_permiso: 403, duplicado: 409, error: 500 }[res.estado as string] ?? 500;
      const error = res.pasos.filter((p) => !p.ok).map((p) => p.detalle).join('; ') || 'Error al crear el comprobante';
      return NextResponse.json({ ok: false, error, estado: res.estado, pasos: res.pasos }, { status });
    }

    // procesarComprobante no guarda retenciones: la columna la sigue escribiendo esta ruta, como antes.
    if (retenciones > 0 && res.id_comprobante != null) {
      await (sb as unknown as SupabaseClient).from('comprobantes_compra').update({ retenciones }).eq('id_comprobante', res.id_comprobante);
    }

    // cargado / en_revision: el comprobante existe pero NO se aplicó. Los formularios solo miran el código HTTP
    // (if (!r.ok)), así que se responde 422 con el motivo para que no muestren "guardado" como si estuviera aplicado.
    if (res.estado === 'cargado' || res.estado === 'en_revision') {
      const motivo = res.pasos.filter((p) => !p.ok).map((p) => p.detalle).join('; ');
      const queda = res.estado === 'en_revision' ? 'queda en revisión' : 'queda cargado para revisión';
      return NextResponse.json(
        { ok: false, error: `Comprobante ${res.id_comprobante} guardado, pero no aplicado (${queda}): ${motivo}`, id_comprobante: res.id_comprobante, estado: res.estado, pasos: res.pasos },
        { status: 422 }
      );
    }

    return NextResponse.json(
      { ok: true, id_comprobante: res.id_comprobante, estado: res.estado, pasos: res.pasos },
      { status: 201 }
    );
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
    const limit = Math.min(parseInt(sp.get('limit') ?? '100'), 5000);

    let q = supabase
      .from('comprobantes_compra')
      .select('id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,total_iva,total_percepciones,retenciones,imputa_cta_cte,imputa_stock,estado,proveedores(id_proveedor,razon_social,condicion_iva)')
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
