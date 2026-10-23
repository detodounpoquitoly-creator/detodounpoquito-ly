import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type Item = {
  fecha: string;
  orden: number;
  tipo: 'FACTURA' | 'NOTA_CREDITO' | 'PAGO';
  concepto: string;
  debe: number;
  haber: number;
};

// Cuenta corriente del proveedor, armada desde sus comprobantes aprobados (sin repetir)
// y los pagos registrados. Facturas suman; notas de crédito y pagos restan.
// Pagos: los movimientos PAGO cargados a mano y los de registrar_movimiento_proveedor (pagos/transferencias desde
// Proveedores), que quedan en pagos_proveedor; su movimiento es CREDITO y por eso no se cuenta dos veces.
export async function GET(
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

    const [comp, mov, pagos] = await Promise.all([
      supabase
        .from('comprobantes_compra')
        .select('id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante')
        .eq('id_proveedor', idProv)
        .eq('estado', 'APROBADO')
        .eq('imputa_cta_cte', true),
      supabase
        .from('movimientos_cuenta_proveedor')
        .select('id_movimiento_cc,tipo,concepto,importe,fecha_operacion')
        .eq('id_proveedor', idProv)
        .not('tipo', 'in', '(DEBITO,CREDITO)'),
      supabase
        .from('pagos_proveedor')
        .select('id_pago_prov,medio_pago,monto,numero_referencia,fecha_pago')
        .eq('id_proveedor', idProv),
    ]);
    if (comp.error) throw comp.error;
    if (mov.error) throw mov.error;
    if (pagos.error) throw pagos.error;

    const vistos = new Set<string>();
    const items: Item[] = [];

    for (const c of comp.data ?? []) {
      const t = String(c.tipo_comprobante ?? '').toUpperCase();
      const esNC = t.startsWith('NOTA_CREDITO');
      const esFactura = t.startsWith('FACTURA') || t.startsWith('NOTA_DEBITO');
      if (!esNC && !esFactura) continue; // remitos y otros no mueven la cuenta

      const numero = String(c.numero_comprobante ?? '');
      const clave = `${esNC ? 'NC' : 'F'}-${numero.replace(/\D/g, '').replace(/^0+/, '')}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);

      const monto = Number(c.total_comprobante) || 0;
      const etiqueta = t
        .replace('NOTA_CREDITO', 'Nota de crédito')
        .replace('NOTA_DEBITO', 'Nota de débito')
        .replace('FACTURA', 'Factura')
        .replace(/_/g, ' ');
      items.push({
        fecha: c.fecha_comprobante ?? '',
        orden: c.id_comprobante,
        tipo: esNC ? 'NOTA_CREDITO' : 'FACTURA',
        concepto: `${etiqueta} ${numero}`.trim(),
        debe: esNC ? 0 : monto,
        haber: esNC ? monto : 0,
      });
    }

    for (const m of mov.data ?? []) {
      items.push({
        fecha: m.fecha_operacion ?? '',
        orden: 1_000_000_000 + m.id_movimiento_cc,
        tipo: 'PAGO',
        concepto: m.concepto || m.tipo,
        debe: 0,
        haber: Number(m.importe) || 0,
      });
    }

    for (const p of pagos.data ?? []) {
      items.push({
        fecha: p.fecha_pago ?? '',
        orden: 2_000_000_000 + p.id_pago_prov,
        tipo: 'PAGO',
        concepto: `Pago vía ${p.medio_pago}${p.numero_referencia ? ` · ${p.numero_referencia}` : ''}`,
        debe: 0,
        haber: Number(p.monto) || 0,
      });
    }

    items.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);

    let saldo = 0;
    const filas = items.map((i) => {
      saldo = Math.round((saldo + i.debe - i.haber) * 100) / 100;
      return { ...i, saldo };
    });

    return NextResponse.json({ id_proveedor: idProv, saldo_final: saldo, total: filas.length, filas });
  } catch (error) {
    console.error('Error obteniendo cuenta:', error);
    return NextResponse.json({ error: 'Error al obtener la cuenta' }, { status: 500 });
  }
}
