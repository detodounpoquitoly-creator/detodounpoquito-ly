// Lectura de Google Drive (REST, sin dependencias), solo lectura.
// Prioridad de credenciales:
//  1) OAuth con la cuenta del administrador: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN.
//  2) Cuenta de servicio (fallback): GOOGLE_SERVICE_ACCOUNT_JSON o GOOGLE_SERVICE_ACCOUNT.
import { createSign } from 'crypto';

// Drive completo (no solo lectura): ademas de leer comprobantes y listas, la app
// archiva listas viejas en Descartes/ y deja el _encabezados.json en cada carpeta.
const SCOPE = 'https://www.googleapis.com/auth/drive';
export const OAUTH_SCOPE = SCOPE;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE = 'https://www.googleapis.com/drive/v3';

type ServiceAccount = { client_email: string; private_key: string };

export type ArchivoDrive = { id: string; name: string; mimeType: string; modifiedTime: string; size?: string };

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
  if (!res.ok || !data.access_token) throw new Error(`Google rechazó el token OAuth (${res.status}). Repetí la autorización del administrador.`);
  return data.access_token as string;
}

function leerCredencial(): ServiceAccount {
  // Acepta el nombre estándar y el que quedó cargado en Vercel.
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? process.env.GOOGLE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Falta la credencial de Google: definí GOOGLE_SERVICE_ACCOUNT_JSON (o GOOGLE_SERVICE_ACCOUNT) en Vercel.');
  let j: ServiceAccount;
  try {
    j = JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no es JSON válido.');
  }
  if (!j.client_email || !j.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no tiene client_email o private_key.');
  return j;
}

async function tokenDeAcceso(): Promise<string> {
  const oauth = await tokenOAuth();
  if (oauth) return oauth;
  const sa = leerCredencial();
  const ahora = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cabecera = b64({ alg: 'RS256', typ: 'JWT' });
  const claims = b64({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: ahora, exp: ahora + 3600 });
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

async function drive<T>(token: string, ruta: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${DRIVE}${ruta}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive ${ruta} respondió ${res.status}.`);
  return (await res.json()) as T;
}

// Busca la carpeta por nombre y lista sus archivos (no subcarpetas).
export async function listarCarpeta(nombre: string): Promise<{ carpetaId: string; archivos: ArchivoDrive[] }> {
  const token = await tokenDeAcceso();
  const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const carpetas = await drive<{ files: { id: string; name: string }[] }>(token, '/files', {
    q: `name = '${q(nombre)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id,name)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const carpeta = carpetas.files?.[0];
  if (!carpeta) throw new Error(`No encuentro la carpeta "${nombre}" compartida con la cuenta de servicio.`);

  const archivos = await drive<{ files: ArchivoDrive[] }>(token, '/files', {
    q: `'${carpeta.id}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id,name,mimeType,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '200',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  return { carpetaId: carpeta.id, archivos: archivos.files ?? [] };
}

// Bytes de un archivo de la carpeta (solo lectura). Para PDF se usa la capa de texto, sin OCR.
export async function descargarArchivo(fileId: string): Promise<ArrayBuffer> {
  const token = await tokenDeAcceso();
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Drive descarga ${fileId} respondió ${res.status}.`);
  return res.arrayBuffer();
}

// Hijos directos de una carpeta por ID (solo lectura): subcarpetas y archivos. Primera página (hasta 1000).
export async function listarHijos(parentId: string): Promise<{ carpetas: { id: string; name: string }[]; archivos: ArchivoDrive[] }> {
  const token = await tokenDeAcceso();
  const r = await drive<{ files?: ArchivoDrive[] }>(token, '/files', {
    q: `'${parentId}' in parents and trashed = false`,
    fields: 'files(id,name,mimeType,modifiedTime,size)',
    orderBy: 'name',
    pageSize: '1000',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const todos = r.files ?? [];
  return {
    carpetas: todos.filter((f) => f.mimeType === 'application/vnd.google-apps.folder').map((f) => ({ id: f.id, name: f.name })),
    archivos: todos.filter((f) => f.mimeType !== 'application/vnd.google-apps.folder'),
  };
}
