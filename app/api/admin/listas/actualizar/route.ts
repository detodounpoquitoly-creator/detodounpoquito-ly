import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { importarLista } from '@/lib/scripts/importar-lista';

// Confirma una lista ya cargada: aplica el costo de los renglones marcados (ids de historial_costos_producto)
// a sus productos, con las mismas reglas de precios del importador (costo base, costo con IVA, precios y márgenes).
// Los costos que bajan no se aplican solos: quedan para confirmar en "Costo bajó".
// POST { ids: number[] }  →  { ok, resultados: [{ id_historial, estado, detalle }] }
export async function POST(request: NextRequest) {
  const { sb, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const body = await request.json().catch(() => null) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? [...new Set((body!.ids as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  if (!ids.length) return NextResponse.json({ error: 'Marcá al menos un producto' }, { status: 400 });
  if (ids.length > 500) return NextResponse.json({ error: 'Máximo 500 productos por vez' }, { status: 400 });

  const { data: filas, error } = await sb.from('historial_costos_producto')
    .select('id_historial,id_producto,id_proveedor,precio_unitario,descuento_pct,fecha_documento,numero_documento,tipo_fuente')
    .in('id_historial', ids).eq('tipo_fuente', 'lista');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!filas?.length) return NextResponse.json({ error: 'No se encontraron esos renglones de lista' }, { status: 404 });

  // Una importación por lista (proveedor + fecha + IdLista).
  const grupos = new Map<string, typeof filas>();
  for (const f of filas) {
    const k = `${f.id_proveedor}|${f.fecha_documento}|${f.numero_documento}`;
    grupos.set(k, [...(grupos.get(k) ?? []), f]);
  }

  const resultados: { id_historial: number; id_producto: number; estado: string; detalle: string }[] = [];
  for (const [, grupo] of grupos) {
    const { id_proveedor, fecha_documento, numero_documento } = grupo[0];
    // El nombre con el que el proveedor llama a cada producto (su alias) hace que el emparejamiento sea exacto.
    const { data: alias } = await sb.from('alias_producto_proveedor').select('id_producto,descripcion_original')
      .eq('id_proveedor', id_proveedor).in('id_producto', grupo.map((g) => g.id_producto)).order('id_alias');
    const nombreDe = new Map<number, string>();
    for (const a of alias ?? []) if (!nombreDe.has(a.id_producto)) nombreDe.set(a.id_producto, String(a.descripcion_original));

    const usables = grupo.filter((g) => nombreDe.has(g.id_producto));
    for (const g of grupo) if (!nombreDe.has(g.id_producto)) resultados.push({ id_historial: g.id_historial, id_producto: g.id_producto, estado: 'sin_alias', detalle: 'El producto no tiene nombre en el proveedor' });
    if (!usables.length) continue;

    const contenido = usables.map((g) => `${nombreDe.get(g.id_producto)!.replace(/[;\n\r]/g, ' ')};${Number(g.precio_unitario)};${Number(g.descuento_pct) || 0}`).join('\n');
    const res = await importarLista(sb, {
      id_proveedor, contenido, nombre_lista: String(numero_documento ?? 'Lista').slice(0, 200), fecha_lista: String(fecha_documento),
      mapeo: { tipo_origen: 'CSV', separador_csv: ';', fila_inicio: 1, columna_descripcion: '1', columna_precio: '2', columna_codigo: null, columna_descuento: '3' },
      usuario: nombre || user.email || 'admin', lista_con_iva: false,
    }, { aplicar: true });

    usables.forEach((g, i) => {
      const fila = res.filas[i]; // mismo orden que las líneas enviadas
      resultados.push({ id_historial: g.id_historial, id_producto: g.id_producto, estado: fila?.estado ?? res.estado, detalle: fila?.detalle ?? (res.errores?.[0] ?? '') });
    });
  }

  const aplicados = resultados.filter((r) => r.estado === 'aplicado').length;
  return NextResponse.json({ ok: true, aplicados, resultados });
}
