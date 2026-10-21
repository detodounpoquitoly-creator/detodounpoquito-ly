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
    const id_producto = searchParams.get('id_producto');
    const limit = parseInt(searchParams.get('limit') || '20');

    if (!id_producto) 
      return NextResponse.json({ error: 'Falta id_producto' }, { status: 400 });

    const { data } = await supabase
      .from('historial_precios')
      .select('*')
      .eq('id_producto', parseInt(id_producto))
      .order('fecha_cambio', { ascending: false })
      .limit(limit);

    return NextResponse.json({
      id_producto: parseInt(id_producto),
      total: data?.length || 0,
      historial: data,
      generadoEn: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error obteniendo historial:', error);
    return NextResponse.json(
      { error: 'Error al obtener historial' },
      { status: 500 }
    );
  }
}
