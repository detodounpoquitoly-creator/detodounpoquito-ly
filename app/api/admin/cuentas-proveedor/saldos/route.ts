import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(request: NextRequest) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { data: saldos } = await supabase
      .from('proveedores')
      .select(`
        id_proveedor,
        razon_social,
        cuentas_proveedor(saldo_deuda)
      `)
      .eq('estado', 'activo');

    return NextResponse.json({
      total: saldos?.length || 0,
      saldos: saldos,
      generadoEn: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error obteniendo saldos:', error);
    return NextResponse.json(
      { error: 'Error al obtener saldos' },
      { status: 500 }
    );
  }
}
