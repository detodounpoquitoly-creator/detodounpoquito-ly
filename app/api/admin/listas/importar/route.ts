import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { importarLista, type EntradaLista } from '@/lib/scripts/importar-lista';

// POST { id_proveedor, contenido (texto CSV), nombre_lista, fecha_lista, id_mapeo? | mapeo?, vinculos_confirmados?, aplicar? }
// Por defecto simula y devuelve fila por fila lo que cambiaría; con aplicar=true escribe precios e historiales.
// vinculos_confirmados: { "<nº de fila>": id_producto } elegidos a mano en la pantalla.
function vinculosDe(v: unknown): Record<number, number> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: Record<number, number> = {};
  for (const [fila, id] of Object.entries(v as Record<string, unknown>)) {
    const f = Number(fila), p = Number(id);
    if (Number.isInteger(f) && f > 0 && Number.isInteger(p) && p > 0) out[f] = p;
  }
  return out;
}

export async function POST(request: NextRequest) {
  const { sb, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let body: Partial<EntradaLista> & { aplicar?: unknown; registrar?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (typeof body.contenido !== 'string' || body.contenido.length > 5_000_000) {
    return NextResponse.json({ error: 'Falta el contenido del CSV (máximo 5 MB)' }, { status: 400 });
  }

  // Cargar la lista: Nro = fecha de la lista sin barras (26/10/2026 → 26102026); IdLista = proveedor sin espacios + Nro.
  // Son automáticos, solo identifican y no se recalculan.
  let registrar: { id_lista: string } | undefined;
  if (body.registrar === true) {
    const { data: prov } = await sb.from('proveedores').select('razon_social').eq('id_proveedor', Number(body.id_proveedor)).maybeSingle();
    const f = String(body.fecha_lista ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!prov || !f) return NextResponse.json({ error: 'Para cargar la lista hacen falta el proveedor y la fecha de la lista (AAAA-MM-DD)' }, { status: 400 });
    const nro = `${f[3]}${f[2]}${f[1]}`;
    registrar = { id_lista: `${String(prov.razon_social).replace(/[^A-Za-z0-9]/g, '')}${nro}` };
  }

  // Sin red de seguridad, cualquier excepción salía como página HTML y la pantalla mostraba
  // "SyntaxError: Unexpected token '<'". Ahora el motivo viaja como JSON y queda en el log del Worker.
  let res: Awaited<ReturnType<typeof importarLista>>;
  try {
    res = await importarLista(sb, {
      id_proveedor: Number(body.id_proveedor),
      contenido: body.contenido,
      nombre_lista: String(body.nombre_lista ?? ''),
      fecha_lista: String(body.fecha_lista ?? ''),
      id_mapeo: body.id_mapeo ? Number(body.id_mapeo) : undefined,
      mapeo: body.mapeo,
      usuario: nombre || user.email || 'admin',
      vinculos_confirmados: vinculosDe(body.vinculos_confirmados),
      lista_con_iva: body.lista_con_iva === true,
      lista_iva_pct: body.lista_con_iva === true ? Number(body.lista_iva_pct) || undefined : undefined,
      marca: typeof body.marca === 'string' ? body.marca : undefined,
      costo_tipo: body.costo_tipo,
      archivo_path: typeof body.archivo_path === 'string' ? body.archivo_path : undefined,
      id_archivo_drive: typeof body.id_archivo_drive === 'string' ? body.id_archivo_drive : undefined,
    }, { aplicar: body.aplicar === true, registrar });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    console.error(`Listas: falló la importación (aplicar=${body.aplicar === true}) — ${mensaje}`);
    return NextResponse.json({ error: `No se pudo procesar la lista: ${mensaje}` }, { status: 500 });
  }

  const status = { invalido: 400, sin_permiso: 403 }[res.estado as string] ?? 200;
  // Deja rastro en `wrangler tail`: con qué modo entró y qué contestó (para diagnosticar sin la pantalla).
  console.log(`Listas: proveedor=${body.id_proveedor} aplicar=${body.aplicar === true} registrar=${registrar ? "si" : "no"} → ${res.estado} (${res.filas.length} filas, ${res.errores.length} errores)`);
  return NextResponse.json(res, { status });
}
