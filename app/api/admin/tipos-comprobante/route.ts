import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// GET: lista todos los tipos (predefinidos + custom activos)
export async function GET(_request: NextRequest) {
  try {
    const { user } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { data, error } = await supabase
      .from('tipos_comprobante')
      .select('id,nombre,movimiento,es_custom')
      .eq('activo', true)
      .order('id');

    if (error) throw error;
    return NextResponse.json(data ?? []);
  } catch (e) {
    // Si la tabla no existe todavía, devolver los predefinidos hardcodeados
    const tiposPredefinidos = [
      { id: 1, nombre: 'FACTURA_A', movimiento: 'debe', es_custom: false },
      { id: 2, nombre: 'FACTURA_B', movimiento: 'debe', es_custom: false },
      { id: 3, nombre: 'FACTURA_C', movimiento: 'debe', es_custom: false },
      { id: 4, nombre: 'NOTA_CREDITO_A', movimiento: 'haber', es_custom: false },
      { id: 5, nombre: 'NOTA_CREDITO_B', movimiento: 'haber', es_custom: false },
      { id: 6, nombre: 'TRANSFERENCIA', movimiento: 'haber', es_custom: false },
      { id: 7, nombre: 'REMITO', movimiento: 'neutral', es_custom: false },
      { id: 8, nombre: 'RECIBO', movimiento: 'haber', es_custom: false },
    ];
    console.warn('tipos_comprobante table not found, returning defaults:', e);
    return NextResponse.json(tiposPredefinidos);
  }
}

// POST: crear tipo custom
export async function POST(request: NextRequest) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const body = await request.json();
    const nombre = String(body.nombre ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    const movimiento = body.movimiento;

    if (!nombre || nombre.length < 2) {
      return NextResponse.json({ error: 'Nombre requerido (mínimo 2 caracteres)' }, { status: 400 });
    }
    if (!['debe', 'haber', 'neutral'].includes(movimiento)) {
      return NextResponse.json({ error: 'Movimiento inválido (debe, haber o neutral)' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('tipos_comprobante')
      .insert({ nombre, movimiento, es_custom: true })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: `Ya existe el tipo "${nombre}"` }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error('Error creando tipo comprobante:', error);
    return NextResponse.json({ error: 'Error al crear el tipo' }, { status: 500 });
  }
}
