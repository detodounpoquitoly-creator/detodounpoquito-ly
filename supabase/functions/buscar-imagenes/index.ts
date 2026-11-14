import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Producto { id_producto: number; nombre: string; marca: string | null; }
interface Resultado { id_producto: number; nombre: string; url: string | null; estado: "ok" | "sin_imagen" | "url_invalida" | "error"; detalle?: string; }

const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "es-AR,es;q=0.9",
};

function esImagenReal(url: string): boolean {
  const u = url.toLowerCase();
  return !u.includes("placeholder") && !u.includes("/logo") && !u.includes("sprite")
    && !u.includes("noimage") && !u.includes("no-image") && !u.includes("/icon")
    && !u.includes("encrypted-tbn") && !u.includes("data:image") && !u.includes("bing.com");
}

function extraerImg(html: string, baseUrl: string): string | null {
  const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  if (og?.[1]) { const u = og[1].startsWith("http") ? og[1] : new URL(og[1], baseUrl).href; if (esImagenReal(u)) return u; }

  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const items: unknown[] = Array.isArray(data) ? data : (data["@graph"] ? data["@graph"] : [data]);
      for (const item of items) {
        if (typeof item === "object" && item !== null) {
          const it = item as Record<string, unknown>;
          if (it["@type"] === "Product" && it.image) {
            const img = Array.isArray(it.image) ? it.image[0] : it.image;
            const url = typeof img === "string" ? img : (img as Record<string, string>)?.url;
            if (url) { const u = url.startsWith("http") ? url : new URL(url, baseUrl).href; if (esImagenReal(u)) return u; }
          }
        }
      }
    } catch { /* ignore */ }
  }

  const woo = html.match(/<img[^>]+class=["'][^"']*wp-post-image[^"']*["'][^>]+src=["']([^"']+)["']/i)
    ?? html.match(/<img[^>]+src=["']([^"']+)["'][^>]+class=["'][^"']*wp-post-image[^"']*["']/i);
  if (woo?.[1]) { if (esImagenReal(woo[1])) return woo[1]; }

  for (const m of html.matchAll(/<img[^>]+src=["'](https:\/\/[^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?)["']/gi)) {
    if (esImagenReal(m[1])) return m[1];
  }
  return null;
}

function primerLinkProducto(html: string, siteUrl: string): string | null {
  const domain = new URL(siteUrl).hostname.replace(/\./g, "\\.");
  const patAbs = new RegExp(`href=["'](https?:\/\/${domain}\/producto\/[^"'#?/][^"'#?]*)["']`, "gi");
  const patRel = /href=["']((?:\/producto\/|\/product\/)[^"'#?/][^"'#?]*)["']/gi;

  const links: Array<{url: string; pos: number}> = [];
  let m: RegExpExecArray | null;
  while ((m = patAbs.exec(html)) !== null) links.push({ url: m[1], pos: m.index });
  if (links.length === 0) {
    while ((m = patRel.exec(html)) !== null) links.push({ url: `${siteUrl}${m[1]}`, pos: m.index });
  }
  if (links.length === 0) return null;

  const asideCloseIdx = html.search(/<\/aside>/i);
  if (asideCloseIdx > 0) {
    const urlsSidebar = new Set(links.filter(l => l.pos <= asideCloseIdx).map(l => l.url));
    return links.find(l => l.pos > asideCloseIdx && !urlsSidebar.has(l.url))?.url ?? null;
  }

  const vistas = new Set<string>(); const unicas: string[] = [];
  for (const { url } of links) { if (!vistas.has(url)) { vistas.add(url); unicas.push(url); } }
  return unicas.length >= 2 ? unicas[1] : unicas[0] ?? null;
}

function variantes(p: Producto): string[] {
  const nombre = p.nombre.trim();
  const marca = p.marca?.trim() ?? "";
  const palabras = nombre.split(/\s+/).filter(w => !/^\d/.test(w) && !/^[Aa]$/.test(w));
  const nombreCorto = palabras.slice(0, 3).join(" ");
  const vs = new Set<string>();
  if (marca) vs.add(`${nombre} ${marca}`);
  vs.add(nombre);
  if (nombreCorto !== nombre) vs.add(nombreCorto);
  if (marca && nombreCorto !== nombre) vs.add(`${nombreCorto} ${marca}`);
  return [...vs].filter(v => v.length >= 3);
}

async function fetchText(url: string, extra?: Record<string,string>): Promise<{text:string;status:number;finalUrl:string}|null> {
  try {
    const resp = await fetch(url, { headers: {...BROWSER_HEADERS,...extra}, signal: AbortSignal.timeout(10000) });
    return { text: await resp.text(), status: resp.status, finalUrl: resp.url || url };
  } catch { return null; }
}

const lastReqByDomain: Record<string, number> = {};
async function fetchWithThrottle(url: string, minGapMs = 1500): Promise<{text:string;status:number;finalUrl:string}|null> {
  const domain = new URL(url).hostname;
  const now = Date.now();
  const wait = (lastReqByDomain[domain] ?? 0) + minGapMs - now;
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastReqByDomain[domain] = Date.now();
  return fetchText(url);
}

/** Bing Images: extrae murl del atributo m={} de los resultados */
async function buscarEnBing(query: string): Promise<{ imgs: string[]; via: string }> {
  try {
    const q = encodeURIComponent(query);
    const url = `https://www.bing.com/images/search?q=${q}&first=1&count=5&mkt=es-AR`;
    const res = await fetchWithThrottle(url, 1500);
    if (!res || res.status >= 400) return { imgs: [], via: `b${res?.status ?? "t"}` };

    // Bing embeds image data in m attribute: m={"murl":"https://...",...}
    // The m attribute is HTML-encoded, so &quot; -> "
    const html = res.text.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, '&');

    // Todas las URLs murl (sin cortar en la primera)
    const imgs: string[] = [];
    const murlPat = /"murl":"(https?:[^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = murlPat.exec(html)) !== null) {
      const candidate = m[1];
      if (esImagenReal(candidate) && !imgs.includes(candidate)) imgs.push(candidate);
    }

    return imgs.length ? { imgs, via: "bing" } : { imgs: [], via: "b_no_img" };
  } catch (e) {
    return { imgs: [], via: `b_ex:${(e instanceof Error ? e.message : "").substring(0,20)}` };
  }
}

async function buscarEnSitio(siteUrl: string, query: string): Promise<{ img: string | null; via: string }> {
  const res = await fetchWithThrottle(`${siteUrl}/?s=${encodeURIComponent(query)}&post_type=product`);
  if (!res || res.status >= 400) return { img: null, via: res ? `s${res.status}` : "t_s" };
  const prodLink = primerLinkProducto(res.text, siteUrl);
  if (!prodLink) return { img: null, via: "0res" };
  const res2 = await fetchWithThrottle(prodLink);
  if (!res2) return { img: null, via: "t_p" };
  const img = extraerImg(res2.text, res2.finalUrl);
  return { img: img ?? null, via: img ? res2.finalUrl : "no_img" };
}

async function esImagenValida(url: string): Promise<boolean> {
  if (!esImagenReal(url)) return false;
  try {
    const resp = await fetch(url, { method: "HEAD", headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5000) });
    return resp.ok && (resp.headers.get("content-type") ?? "").startsWith("image/");
  } catch { return false; }
}

const SITIOS = ["https://distribuidoraerre.com.ar", "https://sedasa.com.ar"];

const MAX_CANDIDATAS = 6;

// Reúne todas las URLs candidatas (Bing y tiendas), sin duplicados, hasta MAX_CANDIDATAS válidas.
async function buscarImagen(p: Producto): Promise<{ urls: { url: string; fuente: string }[]; fuente: string }> {
  const qs = variantes(p);
  const log: string[] = [];
  const urls: { url: string; fuente: string }[] = [];
  const agregar = (url: string, fuente: string) => {
    if (urls.length < MAX_CANDIDATAS && !urls.some(u => u.url === url)) urls.push({ url, fuente });
  };

  // 1. Bing Images (fuente principal)
  for (const q of qs.slice(0, 2)) {
    const { imgs, via } = await buscarEnBing(q);
    log.push(`b[${q.substring(0,12)}]→${via.substring(0,25)}`);
    for (const img of imgs) agregar(img, via);
  }

  // 2. Tiendas
  for (const sitio of SITIOS) {
    const q = qs[0];
    const { img, via } = await buscarEnSitio(sitio, q);
    log.push(`${sitio.includes("erre") ? "e" : "s"}→${via.substring(0,12)}`);
    if (img) agregar(img, via);
  }

  return { urls, fuente: log.join(" ") };
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

function rolDelJwt(token: string): string | null {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - (p.length % 4)) % 4))).role ?? null;
  } catch { return null; }
}

const responder = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// verify_jwt solo exige un JWT válido, y la clave pública de la tienda lo es: sin este chequeo cualquier visitante
// podía disparar la búsqueda y escribir imagen_url con la clave de servicio.
// Carga masiva: solo administrador (es_admin, como las políticas de la fase 3). Los vendedores con
// productos.imagen siguen pudiendo cargar URLs a mano desde app/panel/productos.
async function autorizar(req: Request): Promise<Response | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return responder({ error: "No autenticado" }, 401);
  // Ejecuciones internas (panel de Supabase, tareas programadas) con la clave de servicio. El texto de
  // SUPABASE_SERVICE_ROLE_KEY del runtime no siempre coincide con la clave del proyecto, así que se mira el rol
  // del JWT: con verify_jwt activado el gateway ya validó la firma (si se desactiva, esto deja de ser seguro).
  if (token === SERVICE_KEY || rolDelJwt(token) === "service_role") return null;
  const usuario = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: { user } } = await usuario.auth.getUser(token);
  if (!user) return responder({ error: "No autenticado" }, 401);
  const { data: esAdmin, error } = await usuario.rpc("es_admin");
  if (error || !esAdmin) return responder({ error: "Solo administradores" }, 403);
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return responder({ error: "Usar POST" }, 405);
  const rechazo = await autorizar(req);
  if (rechazo) return rechazo;

  const sb = createClient(SUPABASE_URL, SERVICE_KEY);
  const body = await req.json().catch(() => ({})) as { limit?: number; offset?: number };
  const limit = Math.min(body.limit ?? 10, 50);
  const offset = body.offset ?? 0;

  const { data: productos, error: errQ } = await sb
    .from("productos")
    .select("id_producto, nombre, marca")
    .eq("estado", "ACTIVO")
    .or("imagen_url.is.null,imagen_url.eq.")
    // Solo productos nunca buscados. Descartar la última candidata resetea imagen_intentada_at y vuelven a entrar.
    .is("imagen_intentada_at", null)
    .order("stock_actual", { ascending: false })
    .range(offset, offset + limit - 1);

  if (errQ || !productos) return new Response(JSON.stringify({ error: errQ?.message ?? "Error BD" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const resultados: Resultado[] = [];

  for (const p of productos as Producto[]) {
    const r: Resultado = { id_producto: p.id_producto, nombre: p.nombre, url: null, estado: "sin_imagen", detalle: "" };
    try {
      const { urls, fuente } = await buscarImagen(p);
      const validas: { url: string; fuente: string }[] = [];
      for (const c of urls) if (await esImagenValida(c.url)) validas.push(c);
      // Revisión: nunca escribe imagen_url. Cada candidata válida va a imagen_candidatas hasta confirmarla en /panel/imagenes.
      await sb.from("productos").update({ imagen_intentada_at: new Date().toISOString() }).eq("id_producto", p.id_producto);
      if (validas.length) {
        await sb.from("imagen_candidatas").upsert(
          validas.map(c => ({ id_producto: p.id_producto, url: c.url, fuente: c.fuente })),
          { onConflict: "id_producto,url", ignoreDuplicates: true },
        );
        r.url = validas[0].url; r.estado = "ok"; r.detalle = `${validas.length} candidatas (${fuente})`;
      } else { r.estado = urls.length ? "url_invalida" : "sin_imagen"; r.detalle = fuente; }
    } catch (e: unknown) {
      r.estado = "error"; r.detalle = e instanceof Error ? e.message : String(e);
    }
    resultados.push(r);
  }

  const resumen = {
    total: resultados.length,
    ok: resultados.filter(r => r.estado==="ok").length,
    sin_imagen: resultados.filter(r => r.estado==="sin_imagen").length,
    url_invalida: resultados.filter(r => r.estado==="url_invalida").length,
    error: resultados.filter(r => r.estado==="error").length
  };
  return new Response(JSON.stringify({ resumen, resultados }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
