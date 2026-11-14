import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { pendientesNuevo, procesarArchivoNuevo, type ResultadoNuevo } from '@/lib/ciclo-comprobantes-nuevo';

// Proceso NUEVO en paralelo (no toca /api/admin/ciclo/fire). Lotes chicos por el tiempo máximo de la función.
const LOTE = 5;
export const maxDuration = 60;

export async function POST() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let archivos, carpetaId, saltados;
  try {
    ({ archivos, carpetaId, saltados } = await pendientesNuevo());
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error desconocido';
    console.error('[ciclo-nuevo/fire] pendientes:', msg);
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  const lote = archivos.slice(0, LOTE);
  const resultados: ResultadoNuevo[] = [];
  for (const archivo of lote) {
    try {
      resultados.push(await procesarArchivoNuevo(archivo, carpetaId));
    } catch (err) {
      const detalle = err instanceof Error ? err.message : 'Error desconocido';
      console.error('[ciclo-nuevo/fire] archivo', archivo.name, detalle);
      resultados.push({ nombre: archivo.name, estado: 'error', detalle });
    }
  }

  const cuenta = (estado: string) => resultados.filter((r) => r.estado === estado).length;
  const resto = archivos.length - lote.length;
  const mensaje =
    `Pendientes: ${archivos.length} (saltados: ${saltados}). En este lote: ` +
    `${cuenta('procesado')} procesados, ${cuenta('movido_a_revisar')} a Revisar, ${cuenta('papelera')} a papelera, ` +
    `${cuenta('revision')} en revisión, ${cuenta('duplicado')} duplicados, ${cuenta('error')} con error. ` +
    (resto > 0 ? `Quedan ${resto} para el próximo clic.` : archivos.length === 0 ? 'Sin comprobantes nuevos.' : 'Lote completo.');

  return NextResponse.json({ ok: true, mensaje, resultados });
}
