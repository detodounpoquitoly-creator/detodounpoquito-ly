// Única fuente de credenciales de Google Drive. Orden:
//  1) OAuth del administrador: refresh token guardado en la base y, si no hay, el de Vercel (GOOGLE_OAUTH_REFRESH_TOKEN).
//  2) Cuenta de servicio (GOOGLE_SERVICE_ACCOUNT_JSON o GOOGLE_SERVICE_ACCOUNT).
// Lo usan la lectura (google-drive.ts) y la escritura (google-drive-nuevo.ts).
import { createSign } from 'crypto';
import { refreshTokenPrioritario } from '@/lib/google-token';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

type ServiceAccount = { client_email: string; private_key: string };

function leerCuentaServicio(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? process.env.GOOGLE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Falta la credencial de Google: definí GOOGLE_SERVICE_ACCOUNT_JSON (o GOOGLE_SERVICE_ACCOUNT) en Vercel.');
  let j: ServiceAccount;
  try { j = JSON.parse(raw); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no es JSON válido.'); }
  if (!j.client_email || !j.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no tiene client_email o private_key.');
  return j;
}

// Estrictos: avisan con un mensaje claro por qué falló.
async function tokenCuentaServicio(): Promise<string> {
  const sa = leerCuentaServicio();
  const ahora = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cabecera = b64({ alg: 'RS256', typ: 'JWT' });
  const claims = b64({ iss: sa.client_email, scope: DRIVE_SCOPE, aud: TOKEN_URL, iat: ahora, exp: ahora + 3600 });
  const firma = createSign('RSA-SHA256').update(`${cabecera}.${claims}`).sign(sa.private_key, 'base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabecera}.${claims}.${firma}` }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`Google rechazó la cuenta de servicio (${res.status}).`);
  return data.access_token as string;
}

async function tokenOAuth(): Promise<string | null> {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refresh = await refreshTokenPrioritario();
  if (!id || !secret || !refresh) return null;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: refresh }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`Google rechazó el token OAuth (${res.status}). Repetí la autorización del administrador.`);
  return data.access_token as string;
}

// Lectura: OAuth si está configurado (si Google lo rechaza, avisa) y, si no, la cuenta de servicio.
export async function tokenLectura(): Promise<string> {
  return (await tokenOAuth()) ?? (await tokenCuentaServicio());
}

// Escritura: todos los tokens que anden, en orden de preferencia (si el OAuth es de solo lectura se reintenta con el siguiente).
export async function tokensDrive(): Promise<string[]> {
  const ok = async (f: () => Promise<string | null>) => { try { return await f(); } catch { return null; } };
  const [oauth, servicio] = await Promise.all([ok(tokenOAuth), ok(tokenCuentaServicio)]);
  return [oauth, servicio].filter((t): t is string => Boolean(t));
}
