import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(request: NextRequest) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { data: perfil } = await supabase
      .from('perfiles')
      .select('rol')
      .eq('id', user.id)
      .single();

    if (perfil?.rol !== 'administrador') 
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id_proveedor = searchParams.get('id_proveedor');
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');

    if (!id_proveedor) 
      return NextResponse.json({ error: 'Falta id_proveedor' }, { status: 400 });

    const { data } = await supabase
      .from('movimientos_cuenta_proveedor')
      .select('*')
      .eq('id_proveedor', parseInt(id_proveedor))
      .order('fecha_operacion', { ascending: false })
      .range(offset, offset + limit - 1);

    return NextResponse.json({
      id_proveedor: parseInt(id_proveedor),
      total: data?.length || 0,
      movimientos: data,
      generadoEn: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error obteniendo movimientos:', error);
    return NextResponse.json(
      { error: 'Error al obtener movimientos' },
      { status: 500 }
    );
  }
}
