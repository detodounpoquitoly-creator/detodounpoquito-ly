import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(request: NextRequest) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { data: perfil } = await supabase
      .from('perfiles')
      .select('rol')
      .eq('id', user.id)
      .single();

    if (perfil?.rol !== 'administrador') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const nombre = request.nextUrl.searchParams.get('nombre') || '';
    const estado = request.nextUrl.searchParams.get('estado') || '';
    const limit = parseInt(request.nextUrl.searchParams.get('limit') || '100');
    const offset = parseInt(request.nextUrl.searchParams.get('offset') || '0');

    let query = supabase
      .from('proveedores')
      .select('*', { count: 'exact' });

    if (nombre) {
      query = query.ilike('razon_social', `%${nombre}%`);
    }

    if (estado && estado !== 'todos') {
      query = query.eq('estado', estado);
    }

    const { data, count, error } = await query
      .order('razon_social', { ascending: true })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    return NextResponse.json({
      total: count || 0,
      proveedores: data || [],
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error listando proveedores:', error);
    return NextResponse.json(
      { error: 'Error al listar proveedores' },
      { status: 500 }
    );
  }
}
