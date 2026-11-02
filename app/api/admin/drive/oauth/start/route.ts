import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { usuarioActual } from '@/lib/supabase/server';
import { OAUTH_SCOPE } from '@/lib/google-drive';

// Inicia la autorización de Google con la cuenta del administrador (solo lectura de Drive).
// Solo administradores. El state se guarda en una cookie httpOnly para validar el retorno.
export async function GET(request: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.redirect(new URL('/login', request.url));
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: 'Falta GOOGLE_OAUTH_CLIENT_ID en Vercel.' }, { status: 500 });
  }

  const state = randomBytes(24).toString('hex');
  const redirectUri = `${new URL(request.url).origin}/api/admin/drive/oauth/callback`;
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: OAUTH_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  }).toString();

  const res = NextResponse.redirect(url);
  res.cookies.set('drive_oauth_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/admin/drive/oauth', maxAge: 600 });
  return res;
}
