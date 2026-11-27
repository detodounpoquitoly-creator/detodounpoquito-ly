// Ayuda del panel como base de conocimiento del asistente: content/ayuda.html se parte en tarjetas
// (<details class="card" id>) y se busca por palabras. Se excluye la tarjeta de "datos no confirmados".
import { readFileSync } from "node:fs";
import path from "node:path";

export type Fragmento = { id: string; titulo: string; texto: string; roles: string[] };
const EXCLUIDAS = new Set(["datos-no-confirmados"]);

const VACIAS = new Set(["como", "que", "para", "por", "con", "una", "uno", "del", "los", "las", "hago", "puedo", "donde"]);
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function aTexto(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ")
    .replace(/<\/(p|li|tr|h\d|div)>/g, "\n").replace(/<br\s*\/?>/g, "\n").replace(/<\/t[dh]>/g, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export function partirAyuda(html: string): Fragmento[] {
  const salida: Fragmento[] = [];
  for (const m of html.matchAll(/<details class="card"[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/details>/g)) {
    if (EXCLUIDAS.has(m[1])) continue;
    const roles = (m[0].match(/data-roles="([^"]*)"/)?.[1] ?? "").split(/\s+/);
    const titulo = aTexto(m[2].match(/<summary[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/)?.[1]?.replace(/<small[\s\S]*$/, "") ?? m[1]);
    const cuerpo = aTexto(m[2].replace(/<summary[\s\S]*?<\/summary>/, ""));
    if (cuerpo) salida.push({ id: m[1], titulo, texto: cuerpo.slice(0, 1800), roles });
  }
  return salida;
}

let cache: Fragmento[] | null = null;
export function fragmentosAyuda(): Fragmento[] {
  if (!cache) cache = partirAyuda(readFileSync(path.join(process.cwd(), "content", "ayuda.html"), "utf8"));
  return cache;
}

// Puntaje simple: palabras de la consulta halladas en el título (x3) y en el texto.
export function buscarAyuda(consulta: string, frags: Fragmento[] = fragmentosAyuda(), max = 3): Fragmento[] {
  const palabras = sinTildes(consulta).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2 && !VACIAS.has(w))
    .map((w) => w.slice(0, Math.max(3, w.length - 2))); // raíz simple: "creo" encuentra "crear"
  if (!palabras.length) return [];
  return frags
    .map((f) => {
      const t = sinTildes(f.titulo), x = sinTildes(f.texto);
      return { f, p: palabras.reduce((a, w) => a + (t.includes(w) ? 3 : 0) + (x.includes(w) ? 1 : 0), 0) };
    })
    .filter((r) => r.p > 0).sort((a, b) => b.p - a.p).slice(0, max).map((r) => r.f);
}
