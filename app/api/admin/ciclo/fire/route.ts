import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { listarCarpeta } from '@/lib/google-drive';

const CARPETA = 'Comprobantes Recibidos';

// Revisa la carpeta de Google Drive de comprobantes recibidos (lectura directa, sin rutinas de Anthropic).
// Credencial: OAuth del administrador (GOOGLE_OAUTH_*) o, en su defecto, cuenta de servicio (ver lib/google-drive.ts).
export async function POST() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  try {
    const { archivos } = await listarCarpeta(CARPETA);
    const pdfs = archivos.filter((a) => a.mimeType === 'application/pdf').length;
    const imagenes = archivos.filter((a) => a.mimeType.startsWith('image/')).length;
    return NextResponse.json({
      ok: true,
      mensaje: `Carpeta "${CARPETA}": ${archivos.length} archivos (${pdfs} PDF, ${imagenes} imágenes). El procesamiento automático todavía no está activo.`,
      archivos: archivos.map((a) => ({ id: a.id, name: a.name, modifiedTime: a.modifiedTime })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error desconocido';
    console.error('[ciclo/fire] drive:', msg);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
