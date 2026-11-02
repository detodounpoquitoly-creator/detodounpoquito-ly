import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { CATALOGO_TIPOS } from '@/lib/tipos-comprobante';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// GET: tipos activos de la base + los del catálogo que todavía no existen en la tabla.
// Así el desplegable muestra el catálogo completo aunque la migración no esté aplicada.
// Un tipo que existe en la tabla pero está inactivo no vuelve a aparecer.
export async function GET(_request: NextRequest) {
  try {
    const { user } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { data, error } = await supabase
      .from('tipos_comprobante')
      .select('id,nombre,movimiento,es_custom,activo')
      .order('id');

    if (error) throw error;
    const filas = data ?? [];
    const conocidos = new Set(filas.map((t) => t.nombre));
    const activos = filas
      .filter((t) => t.activo)
      .map((t) => ({ id: t.id, nombre: t.nombre, movimiento: t.movimiento, es_custom: t.es_custom }));
    const faltantes = CATALOGO_TIPOS
      .filter((t) => !conocidos.has(t.nombre))
      .map((t, i) => ({ id: -(i + 1), ...t }));
    return NextResponse.json([...activos, ...faltantes]);
  } catch (e) {
    // Si la tabla no existe todavía, devolver el catálogo completo
    console.warn('tipos_comprobante no disponible, se devuelve el catálogo:', e);
    return NextResponse.json(CATALOGO_TIPOS.map((t, i) => ({ id: -(i + 1), ...t })));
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
