import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const body = await request.json();
    const { estado } = body;

    if (!estado || !['activo', 'inactivo'].includes(estado)) {
      return NextResponse.json(
        { error: 'Estado inválido (activo o inactivo)' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('proveedores')
      .update({ estado })
      .eq('id_proveedor', id)
      .select()
      .single();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { error: 'Proveedor no encontrado' },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error actualizando estado:', error);
    return NextResponse.json(
      { error: 'Error al actualizar estado' },
      { status: 500 }
    );
  }
}