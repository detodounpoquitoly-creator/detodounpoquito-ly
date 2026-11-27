import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

export async function POST() {
  try {
    const { sb, user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    const { data, error } = await sb.rpc('validar_todos_costos');
    if (error) throw error;
    const items = (data ?? []) as { tiene_descrepancia: boolean }[];
    const conDescrepancia = items.filter((d) => d.tiene_descrepancia);
    return NextResponse.json({ total: items.length, conDescrepancia: conDescrepancia.length, items, generadoEn: new Date().toISOString() });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Error al validar costos' }, { status: 500 });
  }
}
