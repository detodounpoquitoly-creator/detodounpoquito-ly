import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { guardarRefreshToken } from '@/lib/google-token';

// Vuelta de Google: intercambia el código por tokens y guarda el refresh token cifrado
// en la tabla configuracion (así la web puede escribir en Drive sin tocar Vercel).
// Además lo muestra una vez, por si se quiere copiar a Vercel a mano.
export async function GET(request: NextRequest) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.redirect(new URL('/login', request.url));
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const esperado = request.cookies.get('drive_oauth_state')?.value;

  const html = (cuerpo: string, status = 200) =>
    new NextResponse(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorizar Drive</title></head><body style="font-family:system-ui;max-width:640px;margin:32px auto;padding:0 16px;line-height:1.5">${cuerpo}</body></html>`,
      { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );

  if (error) return html(`<h1>Autorización cancelada</h1><p>Google devolvió: ${escapar(error)}</p>`, 400);
  if (!code || !state || !esperado || state !== esperado) {
    return html('<h1>Autorización inválida</h1><p>El estado no coincide. Volvé a iniciar la autorización desde el panel.</p>', 400);
  }

  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!id || !secret) return html('<h1>Falta configuración</h1><p>Cargá GOOGLE_OAUTH_CLIENT_ID y GOOGLE_OAUTH_CLIENT_SECRET en Vercel.</p>', 500);

  const redirectUri = `${url.origin}/api/admin/drive/oauth/callback`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  const data = await res.json();
  if (!res.ok || !data.refresh_token) {
    return html('<h1>No se obtuvo refresh token</h1><p>Revocá el acceso de la app en tu cuenta de Google y volvé a autorizar (la pantalla de consentimiento debe pedirse de nuevo).</p>', 400);
  }

  let guardadoEnBase = true;
  try {
    await guardarRefreshToken(sb, data.refresh_token);
  } catch {
    guardadoEnBase = false;
  }

  const out = html(`
    <h1>Autorización lista</h1>
    ${
      guardadoEnBase
        ? '<p>El acceso quedó guardado (cifrado) en la base: la web ya puede escribir en Drive sin que toques Vercel.</p>'
        : '<p>No se pudo guardar en la base: copiá el valor de abajo a Vercel como <b>GOOGLE_OAUTH_REFRESH_TOKEN</b> (Producción) y volvé a desplegar.</p>'
    }
    <p>Copiá este valor y guardalo en Vercel como <b>GOOGLE_OAUTH_REFRESH_TOKEN</b> (Producción). Se muestra una sola vez; recargar esta página no lo vuelve a mostrar.</p>
    <pre id="rt" style="white-space:pre-wrap;word-break:break-all;background:#111;color:#eee;padding:12px;border-radius:8px"></pre>
    <button onclick="navigator.clipboard.writeText(document.getElementById('rt').textContent)" style="padding:8px 12px">Copiar</button>
    <script>document.getElementById('rt').textContent = ${JSON.stringify(data.refresh_token)};</script>
    <p>Después: entrá a <b>/panel/laboratorio/listas-drive</b> y tocá "Aplicar en Drive" (crea Descartes/ y sube los _encabezados.json).</p>`);
  out.cookies.delete('drive_oauth_state');
  return out;
}

function escapar(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
