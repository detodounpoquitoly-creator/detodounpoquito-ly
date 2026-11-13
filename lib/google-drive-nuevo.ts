// Escritura de Google Drive para el proceso nuevo (mover y borrar). Solo este módulo usa scope de escritura.
// lib/google-drive.ts (lectura) no cambia.
import { createSign } from 'crypto';

const SCOPE_ESCRITURA = 'https://www.googleapis.com/auth/drive';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE = 'https://www.googleapis.com/drive/v3';

type ServiceAccount = { client_email: string; private_key: string };

function leerCredencialEscritura(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? process.env.GOOGLE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Falta la credencial de Google (GOOGLE_SERVICE_ACCOUNT_JSON).');
  const j = JSON.parse(raw) as ServiceAccount;
  if (!j.client_email || !j.private_key) throw new Error('La credencial de Google no tiene client_email o private_key.');
  return j;
}

// Solo cuenta de servicio: el OAuth existente tiene scope de lectura y no sirve para escribir.
async function tokenEscritura(): Promise<string> {
  const sa = leerCredencialEscritura();
  const ahora = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cabecera = b64({ alg: 'RS256', typ: 'JWT' });
  const claims = b64({ iss: sa.client_email, scope: SCOPE_ESCRITURA, aud: TOKEN_URL, iat: ahora, exp: ahora + 3600 });
  const firma = createSign('RSA-SHA256').update(`${cabecera}.${claims}`).sign(sa.private_key, 'base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabecera}.${claims}.${firma}` }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`Google rechazó la cuenta de servicio con escritura (${res.status}).`);
  return data.access_token as string;
}

// Mueve un archivo a otra carpeta quitándolo de la carpeta de origen.
export async function moverArchivo(fileId: string, origenId: string, destinoId: string): Promise<void> {
  const token = await tokenEscritura();
  const params = new URLSearchParams({
    addParents: destinoId,
    removeParents: origenId,
    supportsAllDrives: 'true',
    fields: 'id,parents',
  });
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?${params}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`Drive mover ${fileId} respondió ${res.status}.`);
}

// Envía a la papelera (no borra definitivamente).
export async function enviarAPapelera(fileId: string): Promise<void> {
  const token = await tokenEscritura();
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) throw new Error(`Drive papelera ${fileId} respondió ${res.status}.`);
}
