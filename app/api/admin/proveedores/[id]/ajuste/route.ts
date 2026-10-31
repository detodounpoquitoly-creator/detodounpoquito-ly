import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST: confirma el ajuste actual del proveedor (saldo guardado − saldo del libro). Solo administrador.
// Si después cambia el libro o el saldo, el ajuste vuelve a quedar pendiente de confirmar.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

    const { id } = await params;
    const idProv = parseInt(id);
    if (!idProv) return NextResponse.json({ error: 'Proveedor inválido' }, { status: 400 });

    const [mov, cta] = await Promise.all([
      supabase.from('movimientos_cuenta_proveedor').select('tipo,importe').eq('id_proveedor', idProv),
      supabase.from('cuentas_proveedor').select('saldo_deuda').eq('id_proveedor', idProv).maybeSingle(),
    ]);
    if (mov.error) throw mov.error;
    if (cta.error) throw cta.error;
    if (!cta.data) return NextResponse.json({ error: 'El proveedor no tiene cuenta' }, { status: 404 });

    const libro = (mov.data ?? []).reduce((s, m) => s + (m.tipo === 'DEBITO' ? 1 : -1) * Number(m.importe), 0);
    const ajuste = Math.round((Number(cta.data.saldo_deuda) - libro) * 100) / 100;

    const { error } = await supabase.from('ajustes_saldo_proveedor').upsert({
      id_proveedor: idProv, importe_confirmado: ajuste, confirmado_por: user.email ?? user.id, confirmado_en: new Date().toISOString(),
    });
    if (error) throw error;
    return NextResponse.json({ ok: true, ajuste });
  } catch (error) {
    console.error('Error confirmando ajuste:', error);
    return NextResponse.json({ error: 'Error al confirmar el ajuste' }, { status: 500 });
  }
}
