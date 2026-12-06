import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// DELETE: eliminar un proveedor (solo si no tiene comprobantes ni historial)
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const idProv = Number(id);
    if (!idProv) return NextResponse.json({ error: 'Proveedor inválido' }, { status: 400 });

    // Verificar que no tenga comprobantes asociados
    const { count: compCount } = await supabase
      .from('comprobantes_compra')
      .select('id_comprobante', { count: 'exact', head: true })
      .eq('id_proveedor', idProv);

    if ((compCount ?? 0) > 0) {
      return NextResponse.json({ error: `No se puede borrar: tiene ${compCount} comprobante(s) asociado(s)` }, { status: 409 });
    }

    const { error } = await supabase
      .from('proveedores')
      .delete()
      .eq('id_proveedor', idProv);

    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error borrando proveedor:', error);
    return NextResponse.json({ error: 'Error al borrar proveedor' }, { status: 500 });
  }
}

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
    const upd: Record<string, string | boolean | null> = {};

    // Efectos de cuenta corriente / stock / costo: solo regla_impacto_proveedor (proveedor + tipo).
    // documento_cta_cte y afecta_stock del proveedor quedan sin uso (paso 2, reglas únicas).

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
    // Panel Proveedor: datos de contacto y carpeta de Drive (el logo se sube por /logo).
    if (body.nombre_corto !== undefined) upd.nombre_corto = String(body.nombre_corto).trim() || null;
    if (body.web !== undefined) upd.web = String(body.web).trim() || null;
    if (body.celular !== undefined) upd.celular = String(body.celular).trim() || null;
    if (body.contacto !== undefined) upd.contacto = String(body.contacto).trim() || null;
    if (body.direccion !== undefined) upd.direccion = String(body.direccion).trim() || null;
    if (body.nota !== undefined) upd.nota = String(body.nota).trim() || null;
    if (body.drive_folder_id !== undefined) {
      // Acepta el ID suelto o el link completo de la carpeta de Drive.
      const v = String(body.drive_folder_id).trim();
      const m = /\/folders\/([A-Za-z0-9_-]+)/.exec(v);
      upd.drive_folder_id = (m ? m[1] : v) || null;
    }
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
