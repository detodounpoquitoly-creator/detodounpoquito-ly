import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/supabase/schema/database.types';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { claveDuplicado } from '@/lib/duplicados';

// Borrado físico de un producto duplicado. POST { id_producto, id_conservar }
// - Solo si es duplicado de id_conservar (mismo nombre, marca y presentación).
// - Bloqueado si tiene historial de stock (stock ≠ 0, movimientos, ajustes o ingresos en espera) o referencias que
//   la base no deja borrar (ventas, alias, historial de costos, alertas, propuestas, fraccionados).
// - Los ítems de compra se pasan al producto que se conserva; si el borrado falla, se devuelven.
// - precios, ofertas e historial_precios se borran en cascada. Queda registro en auditoria.
type Sb = SupabaseClient<Database>;
type Tabla = 'movimientos_stock' | 'ajustes_stock' | 'ingresos_sin_confirmar' | 'items_venta' | 'alias_producto_proveedor'
  | 'historial_costos' | 'alertas_stock' | 'propuestas_compra';

export async function POST(request: NextRequest) {
  const { sb: cliente, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const sb = cliente as unknown as Sb;

  const body = await request.json().catch(() => ({}));
  const id = Number(body.id_producto), conservar = Number(body.id_conservar);
  if (!Number.isInteger(id) || !Number.isInteger(conservar) || id === conservar) {
    return NextResponse.json({ error: 'Indicá el producto a borrar y otro distinto a conservar' }, { status: 400 });
  }

  const { data: prods, error } = await sb.from('productos').select('*').in('id_producto', [id, conservar]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const p = prods.find((x) => x.id_producto === id), k = prods.find((x) => x.id_producto === conservar);
  if (!p || !k) return NextResponse.json({ error: 'Producto inexistente' }, { status: 404 });
  if (claveDuplicado(p) !== claveDuplicado(k)) return NextResponse.json({ error: 'No son duplicados (nombre, marca o presentación distintos)' }, { status: 400 });

  // ingresos_sin_confirmar tiene RLS sin políticas (solo la leen funciones SECURITY DEFINER): se cuenta con la
  // clave de servicio, ya verificado que quien llama es administrador. El resto con la sesión.
  const admin = supabaseAdmin() as unknown as Sb;
  const contar = async (t: Tabla) => {
    const c = t === 'ingresos_sin_confirmar' ? admin : sb;
    const r = await c.from(t).select('*', { count: 'exact', head: true }).eq('id_producto', id);
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
    return r.count ?? 0;
  };
  let n: Record<Tabla, number>, hijos: number;
  try {
    const tablas: Tabla[] = ['movimientos_stock', 'ajustes_stock', 'ingresos_sin_confirmar', 'items_venta', 'alias_producto_proveedor', 'historial_costos', 'alertas_stock', 'propuestas_compra'];
    const valores = await Promise.all(tablas.map(contar));
    n = Object.fromEntries(tablas.map((t, i) => [t, valores[i]])) as Record<Tabla, number>;
    const h = await sb.from('productos').select('*', { count: 'exact', head: true }).eq('id_producto_padre', id);
    if (h.error) throw new Error(h.error.message);
    hijos = h.count ?? 0;
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }

  const stock = [
    Number(p.stock_actual) !== 0 && `stock actual ${p.stock_actual}`,
    n.movimientos_stock && `${n.movimientos_stock} movimientos de stock`,
    n.ajustes_stock && `${n.ajustes_stock} ajustes de stock`,
    n.ingresos_sin_confirmar && `${n.ingresos_sin_confirmar} ingresos sin confirmar`,
  ].filter(Boolean);
  if (stock.length) return NextResponse.json({ error: `No se borra: tiene historial de stock (${stock.join(', ')}). Desactivalo en su lugar.` }, { status: 409 });
  const otras = [
    n.items_venta && `${n.items_venta} ventas`, n.alias_producto_proveedor && `${n.alias_producto_proveedor} alias de proveedor`,
    n.historial_costos && `${n.historial_costos} cambios de costo`, n.alertas_stock && 'una alerta de stock',
    n.propuestas_compra && `${n.propuestas_compra} propuestas de compra`, hijos && `${hijos} productos fraccionados`,
  ].filter(Boolean);
  if (otras.length) return NextResponse.json({ error: `No se borra: tiene ${otras.join(', ')}.` }, { status: 409 });

  const items = await sb.from('items_compra').select('id_item').eq('id_producto', id);
  if (items.error) return NextResponse.json({ error: items.error.message }, { status: 500 });
  const ids = items.data.map((i) => i.id_item);
  if (ids.length) {
    const mv = await sb.from('items_compra').update({ id_producto: conservar }).in('id_item', ids);
    if (mv.error) return NextResponse.json({ error: 'No se pudieron pasar los ítems de compra: ' + mv.error.message }, { status: 500 });
  }

  const pr = await sb.from('precios').select('*').eq('id_producto', id).maybeSingle();
  const del = await sb.from('productos').delete().eq('id_producto', id).select('id_producto');
  if (del.error || !del.data?.length) {
    if (ids.length) await sb.from('items_compra').update({ id_producto: id }).in('id_item', ids);
    return NextResponse.json({ error: 'No se pudo borrar: ' + (del.error?.message ?? 'sin permiso') }, { status: 500 });
  }

  await sb.from('auditoria').insert({
    modulo: 'PRODUCTOS', accion: 'ELIMINAR_DUPLICADO', usuario_responsable: (nombre || user.email || 'admin').slice(0, 150),
    descripcion: `Producto ${id} (${p.codigo_interno} ${p.nombre}) borrado; duplicado de ${conservar}. ${ids.length} ítems de compra reasignados.`.slice(0, 1000),
    datos_anteriores: { producto: p, precio: pr.data, items_compra: ids },
  });
  return NextResponse.json({ ok: true, borrado: id, conservado: conservar, items_reasignados: ids.length });
}
