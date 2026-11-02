import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

// GET: estado de la integración con Drive. Los archivos se listan cuando haya Service Account configurada.
export async function GET() {
  const { user } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const configurado = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.DRIVE_ROOT_FOLDER_ID);
  if (!configurado) {
    return NextResponse.json({ configurado: false, archivos: [] }, { status: 503 });
  }
  return NextResponse.json({ configurado: true, archivos: [] });
}
