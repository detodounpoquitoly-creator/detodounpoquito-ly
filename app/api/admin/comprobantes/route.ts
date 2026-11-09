import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// El alta de comprobantes ya no pasa por esta ruta: se carga por /api/admin/comprobantes/manual.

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
