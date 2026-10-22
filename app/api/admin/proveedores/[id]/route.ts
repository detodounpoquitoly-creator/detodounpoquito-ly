import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Actualiza solo los campos que vienen en el body (no pisa dirección ni condición IVA).
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const body = await request.json();
    const upd: Record<string, string | null> = {};

    if (body.razon_social !== undefined) {
      const v = String(body.razon_social).trim();
      if (!v) return NextResponse.json({ error: 'Razón social requerida' }, { status: 400 });
      upd.razon_social = v;
    }
    if (body.cuit !== undefined) {
      const v = String(body.cuit).trim();
      if (!v) return NextResponse.json({ error: 'CUIT requerido' }, { status: 400 });
      upd.cuit = v;
    }
    if (body.email !== undefined) upd.email = String(body.email).trim() || null;
    if (body.telefono !== undefined) upd.telefono = String(body.telefono).trim() || null;
    if (body.estado !== undefined) {
      const v = String(body.estado).toLowerCase();
      if (!['activo', 'inactivo'].includes(v)) {
        return NextResponse.json({ error: 'Estado inválido (activo o inactivo)' }, { status: 400 });
      }
      upd.estado = v;
    }
    if (Object.keys(upd).length === 0) {
      return NextResponse.json({ error: 'Nada para guardar' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('proveedores')
      .update(upd)
      .eq('id_proveedor', Number(id))
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Ya existe un proveedor con ese CUIT' }, { status: 409 });
      }
      throw error;
    }
    if (!data) return NextResponse.json({ error: 'Proveedor no encontrado' }, { status: 404 });

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error editando proveedor:', error);
    return NextResponse.json({ error: 'Error al editar proveedor' }, { status: 500 });
  }
}
