// Token de Google Drive del administrador.
// El refresh token se guarda cifrado en la tabla `configuracion` (que es de lectura publica),
// para que al volver a autorizar no haya que pegar nada en Vercel. La llave sale del
// service role de Supabase, que solo vive en el servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY } from "@/lib/supabase/key";

export const CLAVE_CONFIG = "google_drive_refresh_token";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function llaveCifrado(): Buffer {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY ?? SUPABASE_KEY ?? "";
  return createHash("sha256").update(base).digest();
}

export function cifrarToken(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llaveCifrado(), iv);
  const cifrado = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${cifrado.toString("base64")}`;
}

export function descifrarToken(valor: string | null | undefined): string | null {
  if (!valor) return null;
  try {
    const [version, ivB64, tagB64, textoB64] = valor.split(":");
    if (version !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", llaveCifrado(), Buffer.from(ivB64, "base64"));
    d.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([d.update(Buffer.from(textoB64, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function clientePublico() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  return createClient(url, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Refresh token guardado en la base (cifrado). Null si no hay o no se puede descifrar.
export async function refreshTokenGuardado(): Promise<string | null> {
  try {
    const sb = clientePublico();
    if (!sb) return null;
    const { data, error } = await sb.from("configuracion").select("valor").eq("clave", CLAVE_CONFIG).maybeSingle();
    if (error || !data?.valor) return null;
    return descifrarToken(data.valor);
  } catch {
    return null;
  }
}

// Guarda el refresh token cifrado. El cliente debe tener permisos de escritura (admin).
export async function guardarRefreshToken(sb: unknown, token: string): Promise<void> {
  const cliente = sb as {
    from: (tabla: string) => {
      upsert: (fila: Record<string, string>) => Promise<{ error: { message: string } | null }>;
    };
  };
  const { error } = await cliente.from("configuracion").upsert({ clave: CLAVE_CONFIG, valor: cifrarToken(token) });
  if (error) throw error;
}

// Canjea un refresh token por un access token. Devuelve null si Google lo rechaza.
export async function accessTokenDeRefresh(refresh: string): Promise<string | null> {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!id || !secret || !refresh) return null;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: id, client_secret: secret, refresh_token: refresh }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) return null;
  return data.access_token as string;
}

// Refresh token de la base primero (es el que tiene el scope completo) y despues el de Vercel.
export async function refreshTokenPrioritario(): Promise<string | null> {
  const deBase = await refreshTokenGuardado();
  if (deBase) return deBase;
  return process.env.GOOGLE_OAUTH_REFRESH_TOKEN ?? null;
}
