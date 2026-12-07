// Lectura de Google Drive (REST, sin dependencias), solo lectura.
// Credenciales: ver lib/google-drive-auth.ts (única fuente).
import { DRIVE_SCOPE, tokenLectura } from '@/lib/google-drive-auth';

// Drive completo (no solo lectura): ademas de leer comprobantes y listas, la app
// archiva listas viejas en Descartes/ y deja el _encabezados.json en cada carpeta.
export const OAUTH_SCOPE = DRIVE_SCOPE;
const DRIVE = 'https://www.googleapis.com/drive/v3';

export type ArchivoDrive = { id: string; name: string; mimeType: string; modifiedTime: string; size?: string };

const tokenDeAcceso = tokenLectura;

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

// Nombre de una carpeta por ID (para el encabezado del explorador).
export async function obtenerCarpeta(id: string): Promise<{ id: string; name: string } | null> {
  const token = await tokenDeAcceso();
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(id)}?fields=id,name,mimeType&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const f = (await res.json()) as { id: string; name: string; mimeType?: string };
  if (f.mimeType && f.mimeType !== 'application/vnd.google-apps.folder') return null;
  return { id: f.id, name: f.name };
}

// Busca archivos por nombre en todo el Drive (sin carpetas), los más nuevos primero.
export async function buscarArchivos(texto: string): Promise<ArchivoDrive[]> {
  const token = await tokenDeAcceso();
  const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const r = await drive<{ files?: ArchivoDrive[] }>(token, '/files', {
    q: `name contains '${q(texto)}' and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
    fields: 'files(id,name,mimeType,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '60',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  return r.files ?? [];
}

// Datos de un archivo puntual (nombre, tipo y tamaño) antes de descargarlo.
export async function metadatosArchivo(id: string): Promise<ArchivoDrive | null> {
  const token = await tokenDeAcceso();
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,modifiedTime,size&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return (await res.json()) as ArchivoDrive;
}
