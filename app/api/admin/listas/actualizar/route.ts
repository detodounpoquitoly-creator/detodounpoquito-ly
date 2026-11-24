import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { recalcularCosto } from '@/lib/recalcular-costo';
import { IVA_DEFAULT } from '@/lib/calculos-costos';

// Confirma una lista ya cargada: aplica el costo de los renglones marcados (ids de historial_costos_producto) a sus productos
// con la FÓRMULA ÚNICA de Ly: costo base X = precio de la lista (sin restarle el descuento), el descuento de la lista queda en el
// producto, Total = X × (1 − desc + IVA + percepciones) y el margen sale de margenes_categoria.
// Un costo que baja, uno que no cambia o un salto de más de 50 % no se aplican solos: se informan.
// POST { ids: number[] }  →  { ok, aplicados, resultados: [{ id_historial, id_producto, estado, detalle }] }
const UMBRAL_SOSPECHOSA = 50;
const DESC_MAX = 40;

export async function POST(request: NextRequest) {
  const { sb, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const body = await request.json().catch(() => null) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? [...new Set((body!.ids as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  if (!ids.length) return NextResponse.json({ error: 'Marcá al menos un producto' }, { status: 400 });
  if (ids.length > 500) return NextResponse.json({ error: 'Máximo 500 productos por vez' }, { status: 400 });

  const { data: filas, error } = await sb.from('historial_costos_producto')
    .select('id_historial,id_producto,id_proveedor,precio_unitario,descuento_pct,fecha_documento,numero_documento')
    .in('id_historial', ids).eq('tipo_fuente', 'lista');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!filas?.length) return NextResponse.json({ error: 'No se encontraron esos renglones de lista' }, { status: 404 });

  const adm = supabaseAdmin();
  const usuario: string = String(nombre || user.email || 'admin');
  const resultados: { id_historial: number; id_producto: number; estado: string; detalle: string }[] = [];
  const ahora = new Date().toISOString();

  for (const f of filas) {
    const r = (estado: string, detalle: string) => resultados.push({ id_historial: f.id_historial, id_producto: f.id_producto, estado, detalle });
    const { data: p } = await sb.from('productos').select('id_producto,nombre,costo_base,descuento_pct,iva_pct,tiene_iva,percepcion_pct,retencion_pct').eq('id_producto', f.id_producto).maybeSingle();
    if (!p) { r('sin_producto', 'El producto no existe'); continue; }

    const X = Number(f.precio_unitario);
    const costoAnterior = Number(p.costo_base) || 0;
    const descLista = Number(f.descuento_pct) || 0;
    const descProd = Number(p.descuento_pct) || 0;
    // El descuento de la lista pasa al producto (hasta 40 %, como en el resto del sistema); sin descuento en la lista, queda el del producto.
    const desc = descLista > 0 && descLista <= DESC_MAX ? descLista : descProd;
    const ivaPct = p.iva_pct == null || p.iva_pct === '' ? (p.tiene_iva ? IVA_DEFAULT : 0) : Number(p.iva_pct);

    if (!(X > 0)) { r('invalida', 'El precio de la lista no es válido'); continue; }
    if (costoAnterior > 0 && Math.abs(X - costoAnterior) < 0.005 && desc === descProd) { r('sin_cambio', 'El costo ya coincide'); continue; }
    if (costoAnterior > 0 && X < costoAnterior) { r('baja', `El costo baja (${costoAnterior} → ${X}): se confirma en Productos → Costo bajó`); continue; }
    if (costoAnterior > 0 && (X / costoAnterior - 1) * 100 > UMBRAL_SOSPECHOSA) { r('sospechosa', `El costo sube más de ${UMBRAL_SOSPECHOSA} %: revisalo a mano`); continue; }

    const res = await recalcularCosto(adm, f.id_producto, { X, descPct: desc, ivaPct, piibbPct: Number(p.percepcion_pct) || 0, pivaPct: Number(p.retencion_pct) || 0 }, usuario);
    if (!('ok' in res)) { r('error', String((res as { error?: string }).error ?? 'No se pudo recalcular')); continue; }

    // Descuento de la lista en el producto, marca de precio confirmado e historial.
    await adm.from('productos').update({ descuento_pct: desc, precio_referencia: false, fecha_actualizacion: ahora, usuario_actualizacion: usuario.slice(0, 150) }).eq('id_producto', f.id_producto);
    await adm.from('historial_costos').insert({
      id_producto: f.id_producto, costo_anterior: costoAnterior, costo_nuevo: X,
      origen_cambio: `LISTA ${f.numero_documento ?? ''}`.slice(0, 50), usuario_responsable: usuario.slice(0, 150),
    });
    r('aplicado', `Costo ${costoAnterior} → ${X}${desc ? ` (desc. ${desc}%)` : ''}; total ${res.total}; público ${res.publicoAnterior ?? '—'} → ${res.publico}`);
  }

  const aplicados = resultados.filter((x) => x.estado === 'aplicado').length;
  return NextResponse.json({ ok: true, aplicados, resultados });
}
