import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/supabase/schema/database.types';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { referenciasProducto } from '@/lib/productos-referencias';

// Borrado físico de un producto (botón Borrar del panel de productos). POST { id_producto }
// - Solo administrador. Pensado para altas por error: bloqueado si tiene historial de stock, compras, ventas u otras
//   referencias (lib/productos-referencias.ts); en ese caso se desactiva en su lugar.
// - precios, ofertas e historial_precios se borran en cascada. Queda registro en auditoria con los datos borrados.
type Sb = SupabaseClient<Database>;

export async function POST(request: NextRequest) {
  const { sb: cliente, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const sb = cliente as unknown as Sb;

  const body = await request.json().catch(() => ({}));
  const id = Number(body.id_producto);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Indicá el producto a borrar' }, { status: 400 });

  const { data: p, error } = await sb.from('productos').select('*').eq('id_producto', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!p) return NextResponse.json({ error: 'Producto inexistente' }, { status: 404 });

  let ref: Awaited<ReturnType<typeof referenciasProducto>>;
  try {
    ref = await referenciasProducto(sb, supabaseAdmin() as unknown as Sb, p);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  const motivos = [...ref.stock, ...(ref.compras ? [`${ref.compras} ítems de compra`] : []), ...ref.otras];
  if (motivos.length) return NextResponse.json({ error: `No se borra: tiene ${motivos.join(', ')}. Desactivalo en su lugar.` }, { status: 409 });

  const pr = await sb.from('precios').select('*').eq('id_producto', id).maybeSingle();
  const del = await sb.from('productos').delete().eq('id_producto', id).select('id_producto');
  if (del.error || !del.data?.length) {
    return NextResponse.json({ error: 'No se pudo borrar: ' + (del.error?.message ?? 'sin permiso') }, { status: 500 });
  }

  await sb.from('auditoria').insert({
    modulo: 'PRODUCTOS', accion: 'ELIMINAR_PRODUCTO', usuario_responsable: (nombre || user.email || 'admin').slice(0, 150),
    descripcion: `Producto ${id} (${p.codigo_interno} ${p.nombre}) borrado desde el panel.`.slice(0, 1000),
    datos_anteriores: { producto: p, precio: pr.data },
  });
  return NextResponse.json({ ok: true, borrado: id });
}
