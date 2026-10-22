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
    const { id_proveedor, importe, tipo, concepto } = body;

    if (!id_proveedor || !importe || !tipo) 
      return NextResponse.json({ error: 'Faltan campos' }, { status: 400 });

    const { data: cuenta } = await supabase
      .from('cuentas_proveedor')
      .select('saldo_deuda, id_cuenta')
      .eq('id_proveedor', id_proveedor)
      .single();

    if (!cuenta) return NextResponse.json({ error: 'Sin cuenta' }, { status: 404 });

    const saldo_nuevo = parseFloat(cuenta.saldo_deuda) - parseFloat(importe);

    await supabase
      .from('movimientos_cuenta_proveedor')
      .insert([{
        id_proveedor,
        tipo,
        concepto,
        importe,
        es_credito: true,
        saldo_resultante: saldo_nuevo,
        usuario_responsable: user.email,
        fecha_operacion: new Date().toISOString().split('T')[0]
      }]);

    await supabase
      .from('cuentas_proveedor')
      .update({ saldo_deuda: saldo_nuevo })
      .eq('id_cuenta', cuenta.id_cuenta);

    return NextResponse.json({ exito: true, saldo_nuevo });
  } catch (error) {
    console.error('Error registrando pago:', error);
    return NextResponse.json({ error: 'Error' }, { status: 500 });
  }
}
