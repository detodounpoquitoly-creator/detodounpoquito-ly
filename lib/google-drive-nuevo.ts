// Escritura de Google Drive (mover, crear carpeta, subir texto).
// Credenciales, en orden:
//  1) OAuth del administrador (GOOGLE_OAUTH_CLIENT_ID/SECRET/REFRESH_TOKEN) con scope drive completo.
//  2) Cuenta de servicio (GOOGLE_SERVICE_ACCOUNT_JSON) con scope drive completo.
// Si el token OAuth todavia es de solo lectura, la operacion reintenta con la cuenta de servicio:
// asi el circuito viejo sigue andando hasta que se vuelva a autorizar.
import { createSign } from 'crypto';

const SCOPE_ESCRITURA = 'https://www.googleapis.com/auth/drive';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

type ServiceAccount = { client_email: string; private_key: string };

function leerCredencialEscritura(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? process.env.GOOGLE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Falta la credencial de Google (GOOGLE_SERVICE_ACCOUNT_JSON).');
  const j = JSON.parse(raw) as ServiceAccount;
  if (!j.client_email || !j.private_key) throw new Error('La credencial de Google no tiene client_email o private_key.');
  return j;
}

async function tokenOAuth(): Promise<string | null> {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refresh = process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
  if (!id || !secret || !refresh) return null;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: refresh }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) return null;
  return data.access_token as string;
}

async function tokenCuentaServicio(): Promise<string | null> {
  let sa: ServiceAccount;
  try {
    sa = leerCredencialEscritura();
  } catch {
    return null;
  }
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
  if (!res.ok || !data.access_token) return null;
  return data.access_token as string;
}

// Ejecuta la llamada con OAuth y, si Google la rechaza por permisos, con la cuenta de servicio.
async function conEscritura<T>(llamada: (token: string) => Promise<{ ok: boolean; status: number; data: T }>, que: string): Promise<T> {
  const tokens = [await tokenOAuth(), await tokenCuentaServicio()].filter((t): t is string => Boolean(t));
  if (tokens.length === 0) throw new Error('No hay credencial de Google con permiso de escritura (OAuth ni cuenta de servicio).');
  let ultimoEstado = 0;
  for (const token of tokens) {
    const r = await llamada(token);
    if (r.ok) return r.data;
    ultimoEstado = r.status;
    if (r.status !== 401 && r.status !== 403) break;
  }
  throw new Error(`Drive ${que} respondio ${ultimoEstado}. Si el OAuth sigue en solo lectura, volve a autorizar en /api/admin/drive/oauth/start.`);
}

type HijoDrive = { id: string; name: string; mimeType?: string };

async function pedir<T>(url: string, token: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });
  const texto = await res.text();
  let data: unknown = null;
  try {
    data = texto ? JSON.parse(texto) : null;
  } catch {
    data = texto;
  }
  return { ok: res.ok, status: res.status, data: data as T };
}

// Hijos directos de una carpeta (nombre + id), para buscar por nombre sin duplicar.
export async function hijosDeCarpeta(parentId: string): Promise<HijoDrive[]> {
  const params = new URLSearchParams({
    q: `'${parentId}' in parents and trashed = false`,
    fields: 'files(id,name,mimeType)',
    pageSize: '1000',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await conEscritura<{ files?: HijoDrive[] }>(
    (token) => pedir(`${DRIVE}/files?${params}`, token),
    `listar ${parentId}`,
  );
  return data.files ?? [];
}

// Crea la carpeta si no existe (o devuelve la que ya esta). Idempotente.
export async function asegurarCarpeta(nombre: string, parentId: string): Promise<{ id: string; creada: boolean }> {
  const existente = (await hijosDeCarpeta(parentId)).find(
    (f) => f.name === nombre && f.mimeType === 'application/vnd.google-apps.folder',
  );
  if (existente) return { id: existente.id, creada: false };

  const data = await conEscritura<{ id?: string }>(
    (token) =>
      pedir(`${DRIVE}/files?supportsAllDrives=true&fields=id,name`, token, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: nombre, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] }),
      }),
    `crear carpeta "${nombre}"`,
  );
  if (!data.id) throw new Error(`Drive no devolvio el id de la carpeta "${nombre}".`);
  return { id: data.id, creada: true };
}

// Mueve un archivo a otra carpeta quitandolo de la carpeta de origen.
export async function moverArchivo(fileId: string, origenId: string, destinoId: string): Promise<void> {
  const params = new URLSearchParams({
    addParents: destinoId,
    removeParents: origenId,
    supportsAllDrives: 'true',
    fields: 'id,parents',
  });
  await conEscritura(
    (token) =>
      pedir(`${DRIVE}/files/${encodeURIComponent(fileId)}?${params}`, token, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    `mover ${fileId}`,
  );
}

// Sube un texto plano como archivo. Si ya existe uno con ese nombre en la carpeta, lo reemplaza.
export async function subirTexto(
  nombre: string,
  contenido: string,
  parentId: string,
  mimeType = 'application/json',
): Promise<{ id: string; actualizado: boolean }> {
  const existente = (await hijosDeCarpeta(parentId)).find((f) => f.name === nombre);

  if (existente) {
    const data = await conEscritura<{ id?: string }>(
      (token) =>
        pedir(`${UPLOAD}/files/${encodeURIComponent(existente.id)}?uploadType=media&supportsAllDrives=true&fields=id`, token, {
          method: 'PATCH',
          headers: { 'content-type': `${mimeType}; charset=utf-8` },
          body: contenido,
        }),
      `actualizar ${existente.id}`,
    );
    return { id: data.id ?? existente.id, actualizado: true };
  }

  const boundary = `dtup${Date.now().toString(36)}`;
  const cuerpo =
    `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: nombre, parents: [parentId], mimeType }) +
    `\r\n--${boundary}\r\ncontent-type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    contenido +
    `\r\n--${boundary}--`;
  const data = await conEscritura<{ id?: string }>(
    (token) =>
      pedir(`${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name`, token, {
        method: 'POST',
        headers: { 'content-type': `multipart/related; boundary=${boundary}` },
        body: cuerpo,
      }),
    `subir "${nombre}"`,
  );
  if (!data.id) throw new Error(`Drive no devolvio el id de "${nombre}".`);
  return { id: data.id, actualizado: false };
}

// Envia a la papelera (no borra definitivamente).
export async function enviarAPapelera(fileId: string): Promise<void> {
  await conEscritura(
    (token) =>
      pedir(`${DRIVE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, token, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      }),
    `papelera ${fileId}`,
  );
}
