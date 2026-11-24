import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/supabase/schema/database.types';
import { asegurarProveedor, buscarProveedorPorCuit } from '@/lib/scripts/asegurar-proveedor';
import { procesarComprobante, type ItemComprobante } from '@/lib/scripts/procesar-comprobante';

// Carga manual de un comprobante desde Proveedores.
// POST { cuit, razon_social, tipo_comprobante, numero_comprobante, fecha_comprobante, subtotal,
//        iva?: number|null, percepciones?: number|null, retencion?: { tipo, importe } | null, items: ItemComprobante[], aprobar? }
// - El proveedor se busca por CUIT y, si no existe, se crea.
// - Los ítems se vinculan por alias y pasan por procesarComprobante (duplicados, cuadre, revisión).
// - La retención no integra el total de la factura: el importe se guarda en comprobantes_compra.retenciones y la nota_revision conserva el tipo.
// Pagos: tipo_comprobante PAGO o TRANSFERENCIA + { importe, medio?, referencia?, observaciones? }. Van por
// registrar_movimiento_proveedor (resta la deuda, registra pagos_proveedor y auditoría) y salen en el Haber de la cuenta.
const TIPOS_PAGO = ['PAGO', 'TRANSFERENCIA'] as const;
type Body = {
  cuit?: string; razon_social?: string; tipo_comprobante?: string; numero_comprobante?: string; fecha_comprobante?: string;
  subtotal?: number; iva?: number | null; percepciones?: number | null;
  retencion?: { tipo?: string; importe?: number } | null; items?: ItemComprobante[]; aprobar?: boolean; actualizar_costos?: boolean; costos_descartados?: number[];
  importe?: number; medio?: string; referencia?: string; observaciones?: string;
};

async function registrarPago(sb: SupabaseClient, b: Body) {
  const tipo = String(b.tipo_comprobante).toUpperCase();
  const importe = Math.round(Number(b.importe) * 100) / 100;
  if (!(importe > 0)) return NextResponse.json({ error: 'El importe debe ser mayor a 0' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha_comprobante ?? '')) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
  const medio = tipo === 'TRANSFERENCIA' ? 'Transferencia' : (b.medio || '').trim();
  if (!medio) return NextResponse.json({ error: 'Falta el medio de pago' }, { status: 400 });
  let prov;
  try { prov = await buscarProveedorPorCuit(sb, String(b.cuit ?? '')); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
  const { data, error } = await (sb as unknown as SupabaseClient<Database>).rpc('registrar_movimiento_proveedor', {
    p_id_proveedor: prov.id_proveedor, p_tipo: 'PAGO', p_importe: importe, p_medio: medio.slice(0, 50), p_fecha: b.fecha_comprobante,
    p_referencia: (b.referencia || b.numero_comprobante || '').trim().slice(0, 100) || undefined, p_obs: (b.observaciones || '').trim() || undefined,
  });
  if (error) return NextResponse.json({ estado: 'invalido', error: error.message, proveedor: prov, pasos: [] }, { status: 400 });
  return NextResponse.json({
    estado: 'aplicado', id_comprobante: null, proveedor: prov,
    pasos: [{ paso: 'pago', ok: true, detalle: `${tipo === 'TRANSFERENCIA' ? 'Transferencia' : 'Pago (' + medio + ')'} de $${importe.toFixed(2)} registrado. Saldo: $${Number(data).toFixed(2)}` }],
  });
}

export async function POST(request: NextRequest) {
  const { sb, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let b: Body;
  try { b = await request.json(); } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }); }
  if ((TIPOS_PAGO as readonly string[]).includes(String(b.tipo_comprobante).toUpperCase())) return registrarPago(sb, b);

  const ret = b.retencion && Number(b.retencion.importe) > 0 ? { tipo: (b.retencion.tipo || 'Retención').trim().slice(0, 40), importe: Number(b.retencion.importe) } : null;
  if (b.retencion && !ret) return NextResponse.json({ error: 'La retención necesita un importe mayor a 0' }, { status: 400 });

  let prov;
  try {
    prov = await asegurarProveedor(sb, String(b.cuit ?? ''), String(b.razon_social ?? ''));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const subtotal = Number(b.subtotal), iva = Number(b.iva ?? 0), perc = Number(b.percepciones ?? 0);
  const res = await procesarComprobante(sb, {
    id_proveedor: prov.id_proveedor,
    tipo_comprobante: String(b.tipo_comprobante ?? ''),
    numero_comprobante: String(b.numero_comprobante ?? ''),
    fecha_comprobante: String(b.fecha_comprobante ?? ''),
    subtotal, total_iva: iva, total_percepciones: perc,
    total_comprobante: Math.round((subtotal + iva + perc) * 100) / 100,
    items: Array.isArray(b.items) ? b.items : [],
    usuario_responsable: nombre || user.email || 'admin',
  }, { aprobar: b.aprobar === true, actualizarCostos: b.actualizar_costos === true,
    productosSinCosto: Array.isArray(b.costos_descartados) ? b.costos_descartados.map(Number) : [],
    lectorIngresos: supabaseAdmin() });

  if (ret && res.id_comprobante && !['duplicado', 'invalido', 'sin_permiso', 'error'].includes(res.estado)) {
    const nota = `Retención ${ret.tipo}: $${ret.importe.toFixed(2)} (no incluida en el total)`;
    const actual = await sb.from('comprobantes_compra').select('nota_revision').eq('id_comprobante', res.id_comprobante).single();
    const notaFinal = [actual.data?.nota_revision, nota].filter(Boolean).join(' · ');
    // El importe va a la columna `retenciones` (a futuro, solo de este comprobante nuevo); la nota conserva el tipo (IIBB/IVA…),
    // que la columna no guarda. Si la columna no existe en otro entorno, se guarda solo la nota.
    let up = await sb.from('comprobantes_compra').update({ nota_revision: notaFinal, retenciones: ret.importe }).eq('id_comprobante', res.id_comprobante);
    if (up.error && (up.error.code === '42703' || up.error.code === 'PGRST204')) {
      up = await sb.from('comprobantes_compra').update({ nota_revision: notaFinal }).eq('id_comprobante', res.id_comprobante);
    }
    res.pasos.push({ paso: 'retencion', ok: !up.error, detalle: up.error?.message ?? nota });
  }

  const status = { invalido: 400, sin_permiso: 403, duplicado: 409, error: 500 }[res.estado as string] ?? 200;
  return NextResponse.json({ ...res, proveedor: prov }, { status });
}
