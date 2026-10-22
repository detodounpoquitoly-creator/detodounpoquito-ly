import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    const body = await request.json();
    const { razon_social, email, telefono, direccion, condicion_iva } = body;

    if (!razon_social) {
      return NextResponse.json(
        { error: 'Razón social requerida' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('proveedores')
      .update({
        razon_social,
        email: email || null,
        telefono: telefono || null,
        direccion: direccion || null,
        condicion_iva: condicion_iva || 'IVA Responsable',
      })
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
    console.error('Error editando proveedor:', error);
    return NextResponse.json(
      { error: 'Error al editar proveedor' },
      { status: 500 }
    );
  }
}