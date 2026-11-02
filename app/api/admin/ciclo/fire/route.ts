import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { pendientes, procesarArchivo, type ResultadoArchivo } from '@/lib/ciclo-comprobantes';

// Procesa comprobantes nuevos de Drive: texto del PDF -> Groq -> cargar_comprobante_json.
// Lotes chicos para no pasar el tiempo máximo de la función: el resto queda para el próximo clic.
const LOTE = 5;
export const maxDuration = 60;

export async function POST() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let archivos, totalCarpeta;
  try {
    ({ archivos, totalCarpeta } = await pendientes());
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error desconocido';
    console.error('[ciclo/fire] pendientes:', msg);
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  const lote = archivos.slice(0, LOTE);
  const resultados: ResultadoArchivo[] = [];
  for (const archivo of lote) {
    try {
      resultados.push(await procesarArchivo(archivo));
    } catch (err) {
      const detalle = err instanceof Error ? err.message : 'Error desconocido';
      console.error('[ciclo/fire] archivo', archivo.name, detalle);
      resultados.push({ nombre: archivo.name, estado: 'error', detalle });
    }
  }

  const cuenta = (estado: string) => resultados.filter((r) => r.estado === estado).length;
  const resto = archivos.length - lote.length;
  const mensaje =
    `Carpeta: ${totalCarpeta} archivos. Pendientes: ${archivos.length}. ` +
    `En este lote: ${cuenta('procesado')} procesados, ${cuenta('revision')} en revisión, ` +
    `${cuenta('duplicado')} duplicados, ${cuenta('error')} con error, ${cuenta('saltado')} saltados. ` +
    (resto > 0 ? `Quedan ${resto} para el próximo clic.` : archivos.length === 0 ? 'Sin comprobantes nuevos.' : 'Lote completo.');

  return NextResponse.json({ ok: true, mensaje, resultados });
}
