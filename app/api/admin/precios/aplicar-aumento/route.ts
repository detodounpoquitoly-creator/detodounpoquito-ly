import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const { id_producto, porcentaje_aumento, motivo } = body;

    if (!id_producto || !porcentaje_aumento) 
      return NextResponse.json({ error: 'Faltan campos' }, { status: 400 });

    const { data: producto } = await supabase
      .from('productos')
      .select('id_producto')
      .eq('id_producto', id_producto)
      .single();

    if (!producto) return NextResponse.json({ error: 'Producto no existe' }, { status: 404 });

    const { data: precios } = await supabase
      .from('precios')
      .select('precio_publico, margen_publico')
      .eq('id_producto', id_producto)
      .single();

    if (!precios) return NextResponse.json({ error: 'Sin precio' }, { status: 404 });

    const precio_anterior = parseFloat(precios.precio_publico);
    const precio_nuevo = Math.ceil((precio_anterior * (1 + porcentaje_aumento / 100)) / 100) * 100;

    await supabase
      .from('precios')
      .update({ precio_publico: precio_nuevo })
      .eq('id_producto', id_producto);

    await supabase
      .from('historial_precios')
      .insert([{
        id_producto,
        precio_anterior,
        precio_nuevo,
        tipo_cambio: 'MANUAL',
        porcentaje_cambio: porcentaje_aumento,
        margen_anterior: precios.margen_publico,
        usuario_responsable: user.email,
        motivo: motivo || 'Aumento manual'
      }]);

    return NextResponse.json({
      exito: true,
      id_producto,
      precio_anterior,
      precio_nuevo,
      porcentaje_aumento,
      generadoEn: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error aplicando aumento:', error);
    return NextResponse.json({ error: 'Error' }, { status: 500 });
  }
}
