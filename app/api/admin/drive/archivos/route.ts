import { NextResponse } from 'next/server';
import { google } from 'googleapis';
import { usuarioActual } from '@/lib/supabase/server';

// GET: lista los archivos de la carpeta raíz "Comprobantes Recibidos" (incluye subcarpetas).
// Solo accede a la carpeta raíz compartida con la Service Account.
export async function GET() {
  const { user } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const credsRaw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const rootId = process.env.DRIVE_ROOT_FOLDER_ID;
  if (!credsRaw || !rootId) {
    return NextResponse.json({ configurado: false, archivos: [] }, { status: 503 });
  }

  try {
    const auth = new google.auth.GoogleAuth({
      credentials: JSON.parse(credsRaw),
      scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    });
    const drive = google.drive({ version: 'v3', auth });

    // Recorre la carpeta raíz y sus subcarpetas (BFS)
    const archivos: { id: string; nombre: string; tipo: string; carpeta: string; modificado: string | null }[] = [];
    const cola: { id: string; ruta: string }[] = [{ id: rootId, ruta: '' }];
    while (cola.length) {
      const actual = cola.shift()!;
      let pageToken: string | undefined;
      do {
        const res = await drive.files.list({
          q: `'${actual.id}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id,name,mimeType,modifiedTime)',
          pageSize: 200,
          pageToken,
        });
        for (const f of res.data.files ?? []) {
          if (f.mimeType === 'application/vnd.google-apps.folder') {
            cola.push({ id: f.id!, ruta: `${actual.ruta}${f.name}/` });
          } else {
            archivos.push({
              id: f.id!, nombre: f.name ?? '', tipo: f.mimeType ?? '',
              carpeta: actual.ruta, modificado: f.modifiedTime ?? null,
            });
          }
        }
        pageToken = res.data.nextPageToken ?? undefined;
      } while (pageToken);
    }
    return NextResponse.json({ configurado: true, archivos });
  } catch (e) {
    console.error('Drive: error listando archivos', e);
    return NextResponse.json({ error: 'No se pudo leer la carpeta de Drive' }, { status: 502 });
  }
}
