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
  id_comprobante?: number;
};

// Cuenta corriente del proveedor, armada desde movimientos_cuenta_proveedor: el mismo libro que actualizan
// aplicar_cta_cte (DEBITO por factura, CREDITO por nota de crédito) y los pagos (PAGO o CREDITO), y del que sale
// cuentas_proveedor.saldo_deuda. Así el saldo de esta vista coincide con el guardado.
// pagos_proveedor no se suma: cada fila tiene su movimiento en el libro (id_movimiento_cc) y se contaría dos veces;
// solo aporta el medio de pago al concepto. comprobantes_compra aporta el tipo (Factura A, Presupuesto...).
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

    const [mov, comp, pagos] = await Promise.all([
      supabase
        .from('movimientos_cuenta_proveedor')
        .select('id_movimiento_cc,tipo,concepto,referencia_id,importe,fecha_operacion')
        .eq('id_proveedor', idProv),
      supabase
        .from('comprobantes_compra')
        .select('id_comprobante,tipo_comprobante,numero_comprobante')
        .eq('id_proveedor', idProv),
      supabase
        .from('pagos_proveedor')
        .select('id_movimiento_cc,medio_pago')
        .eq('id_proveedor', idProv),
    ]);
    if (mov.error) throw mov.error;
    if (comp.error) throw comp.error;
    if (pagos.error) throw pagos.error;

    // aplicar_cta_cte guarda el número del comprobante en referencia_id.
    const tipoDe = new Map((comp.data ?? []).map((c) => [String(c.numero_comprobante), { tipo: String(c.tipo_comprobante ?? ''), id: c.id_comprobante as number }]));
    const medioDe = new Map((pagos.data ?? []).map((p) => [p.id_movimiento_cc, p.medio_pago]));
    const etiqueta = (t: string) => t.toUpperCase()
      .replace('NOTA_CREDITO', 'Nota de crédito')
      .replace('NOTA_DEBITO', 'Nota de débito')
      .replace('FACTURA', 'Factura')
      .replace(/_/g, ' ');

    const items: Item[] = (mov.data ?? []).map((m) => {
      const importe = Number(m.importe) || 0;
      const info = tipoDe.get(String(m.referencia_id ?? ''));
      const t = info?.tipo;
      const concepto = String(m.concepto || m.tipo);
      const medio = medioDe.get(m.id_movimiento_cc);
      if (m.tipo === 'DEBITO') {
        return {
          fecha: m.fecha_operacion ?? '', orden: m.id_movimiento_cc, tipo: 'FACTURA',
          concepto: t ? `${etiqueta(t)} ${m.referencia_id}` : concepto, debe: importe, haber: 0,
          id_comprobante: info?.id,
        };
      }
      const esNC = (t ?? '').toUpperCase().startsWith('NOTA_CREDITO') || /^nota de cr[eé]dito/i.test(concepto);
      return {
        fecha: m.fecha_operacion ?? '', orden: m.id_movimiento_cc, tipo: esNC ? 'NOTA_CREDITO' : 'PAGO',
        concepto: esNC && t ? `${etiqueta(t)} ${m.referencia_id}` : medio && !concepto.includes(medio) ? `${concepto} · ${medio}` : concepto,
        debe: 0, haber: importe,
        id_comprobante: esNC ? info?.id : undefined,
      };
    });

    items.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);

    let saldo = 0;
    const filas = items.map((i) => {
      saldo = Math.round((saldo + i.debe - i.haber) * 100) / 100;
      return { ...i, saldo };
    });

    // Saldo guardado (el que quedó con los ajustes manuales) vs saldo del libro; la diferencia es el ajuste a confirmar.
    const [cta, conf] = await Promise.all([
      supabase.from('cuentas_proveedor').select('saldo_deuda').eq('id_proveedor', idProv).maybeSingle(),
      supabase.from('ajustes_saldo_proveedor').select('importe_confirmado,confirmado_en').eq('id_proveedor', idProv).maybeSingle(),
    ]);
    const saldoGuardado = cta.data ? Number(cta.data.saldo_deuda) : null;
    const ajuste = saldoGuardado === null ? 0 : Math.round((saldoGuardado - saldo) * 100) / 100;
    const confirmado = !conf.error && conf.data ? Math.abs(Number(conf.data.importe_confirmado) - ajuste) < 0.5 : Math.abs(ajuste) < 0.5;

    return NextResponse.json({
      id_proveedor: idProv, saldo_final: saldo, total: filas.length, filas,
      saldo_guardado: saldoGuardado, ajuste, ajuste_confirmado: confirmado,
    });
  } catch (error) {
    console.error('Error obteniendo cuenta:', error);
    return NextResponse.json({ error: 'Error al obtener la cuenta' }, { status: 500 });
  }
}
