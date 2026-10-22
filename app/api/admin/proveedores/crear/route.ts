import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const { razon_social, cuit, email, telefono, direccion, condicion_iva } = body;

    // Validar campos requeridos
    if (!razon_social || !cuit) {
      return NextResponse.json(
        { error: 'Razón social y CUIT requeridos' },
        { status: 400 }
      );
    }

    // Validar CUIT único
    const { data: existente } = await supabase
      .from('proveedores')
      .select('id_proveedor')
      .eq('cuit', cuit)
      .single();

    if (existente) {
      return NextResponse.json(
        { error: 'CUIT ya existe' },
        { status: 409 }
      );
    }

    // Crear proveedor
    const { data, error } = await supabase
      .from('proveedores')
      .insert([{
        razon_social,
        cuit,
        email: email || null,
        telefono: telefono || null,
        direccion: direccion || null,
        condicion_iva: condicion_iva || 'IVA Responsable',
        estado: 'activo',
        fecha_creacion: new Date().toISOString(),
      }])
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error('Error creando proveedor:', error);
    return NextResponse.json(
      { error: 'Error al crear proveedor' },
      { status: 500 }
    );
  }
}
