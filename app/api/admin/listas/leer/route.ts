import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Lee una lista de precios (foto o PDF) y devuelve su texto "descripcion;precio;codigo" para el cargador de listas.
// No escribe nada: la simulación y el "Aplicar" siguen siendo del cargador existente.
// Lector principal: Anthropic. Si rechaza el archivo, se recurre a Gemini vía la Edge Function `leer-documento`.
export const maxDuration = 120;

const MODELO = process.env.ANTHROPIC_COMPROBANTES_MODEL || "claude-sonnet-5-5";
const MAX = 10 * 1024 * 1024;
const MEDIA: Record<string, string> = { "image/jpeg": "image/jpeg", "image/png": "image/png", "image/webp": "image/webp", "application/pdf": "application/pdf" };

const PROMPT = `Sos el lector de listas de precios de proveedores de DTup (pet shop argentino). Recibís la imagen o el PDF de una LISTA y devolvés SOLO un JSON:
{"es_lista":true|false,"fecha_lista":"YYYY-MM-DD o null","calidad":"buena|dudosa|ilegible","precios_con_iva":true|false|null,"items":[{"codigo":"string o null","descripcion":"string","precio":number}],"observaciones":"string o null"}
Reglas:
- Un item por producto de la lista, en el orden en que aparecen. precio es el precio unitario de la lista (sin IVA salvo que la lista diga lo contrario; anotalo en observaciones).
- Números en pesos con punto de miles y coma decimal convertidos a number (1.234,50 -> 1234.5).
- fecha_lista: la fecha que figura en la lista (por ejemplo "26 de octubre 2026" → 2026-10-26); null si no hay ninguna.
- calidad: "ilegible" si no se pueden leer los renglones con seguridad, "dudosa" si hay partes borrosas o cortadas, "buena" si se lee bien.
- precios_con_iva: true si la lista dice que los precios incluyen IVA, false si dice que son más IVA o netos, null si no lo aclara.
- Si el documento no es una lista de precios, es_lista false e items [].
- No inventes productos ni precios; si una fila es ilegible, omitila y avisalo en observaciones.`;

type ItemLeido = { codigo?: string | null; descripcion?: string; precio?: number };
type Lectura = {
  es_lista?: boolean; fecha_lista?: string | null; calidad?: string; precios_con_iva?: boolean | null;
  items?: ItemLeido[]; observaciones?: string | null;
};
// Lo que devuelve cada lector: el texto del JSON o el motivo por el que no pudo.
type Respuesta = { texto?: string; error?: string };

// El mensaje que devuelve el proveedor dice POR QUÉ falló. Antes se perdía y la pantalla solo mostraba
// "El lector respondió 400": no se podía distinguir un PDF con contraseña de un modelo mal configurado.
function detalleError(cuerpo: unknown): string {
  const error = (cuerpo as { error?: unknown } | null)?.error;
  const mensaje = typeof error === "string"
    ? error
    : (error as { message?: unknown } | null)?.message ?? (cuerpo as { message?: unknown } | null)?.message;
  return typeof mensaje === "string" ? mensaje.replace(/\s+/g, " ").slice(0, 300) : "";
}

// Un renglón sirve si se parece a un nombre de producto: varias letras, mayoría de texto y sin tanto símbolo
// raro (el binario de un PDF o un base64 decodificado caen acá).
function legible(descripcion: unknown): boolean {
  const t = String(descripcion ?? "").trim();
  if (t.length < 3) return false;
  const letras = (t.match(/[a-záéíóúüñ]/gi) ?? []).length;
  const simbolos = (t.match(/[^\w\sáéíóúüñÁÉÍÓÚÜÑ.,%°()\-/]/g) ?? []).length;
  return letras >= 3 && letras / t.length >= 0.5 && simbolos / t.length <= 0.2;
}

function interpretar(texto: string): Lectura | null {
  const desde = texto.indexOf("{");
  const hasta = texto.lastIndexOf("}");
  if (desde < 0 || hasta <= desde) return null;
  try { return JSON.parse(texto.slice(desde, hasta + 1)) as Lectura; } catch { return null; }
}

async function conAnthropic(apiKey: string, media: string, b64: string): Promise<Respuesta> {
  const bloque = media === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: media, data: b64 } }
    : { type: "image", source: { type: "base64", media_type: media, data: b64 } };
  const enviar = (maxTokens: number) => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: maxTokens, system: PROMPT, messages: [{ role: "user", content: [bloque, { type: "text", text: "Leé la lista y devolvé el JSON." }] }] }),
  });
  let res = await enviar(16000);
  let cuerpo: unknown = await res.json().catch(() => null);
  // Si el modelo configurado tiene un techo de salida menor a 16000, se reintenta con 4096.
  if (!res.ok && res.status === 400 && /max_tokens/i.test(detalleError(cuerpo))) {
    res = await enviar(4096);
    cuerpo = await res.json().catch(() => null);
  }
  if (!res.ok) {
    const detalle = detalleError(cuerpo);
    console.error(`Listas: Anthropic ${res.status}${detalle ? ` — ${detalle}` : ""}`);
    return { error: `El lector respondió ${res.status}${detalle ? `: ${detalle}` : ""}` };
  }
  const partes = (cuerpo as { content?: { type?: string; text?: string }[] } | null)?.content ?? [];
  const texto = partes.filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
  return texto ? { texto } : { error: "El lector no devolvió texto" };
}

// Respaldo: la Edge Function `leer-documento` lee con Gemini (la clave GEMINI_API_KEY vive en Supabase,
// no en el Worker). Se le manda el mismo prompt: una sola definición de lo que es una lista.
async function conRespaldo(media: string, b64: string): Promise<Respuesta | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  const r = await fetch(`${url}/functions/v1/leer-documento`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${clave}` },
    body: JSON.stringify({ mime: media, base64: b64, system: PROMPT }),
  });
  const cuerpo: unknown = await r.json().catch(() => null);
  const texto = (cuerpo as { texto?: unknown } | null)?.texto;
  if (r.ok && typeof texto === "string" && texto) return { texto };
  const detalle = detalleError(cuerpo) || (typeof (cuerpo as { error?: unknown } | null)?.error === "string" ? String((cuerpo as { error?: string }).error) : "");
  const motivo = `Gemini respondió ${r.status}${detalle ? `: ${detalle}` : ""}`;
  console.error(`Listas: ${motivo}`);
  return { error: motivo };
}

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en el servidor." }, { status: 503 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("archivo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "El archivo supera los 10 MB" }, { status: 413 });
  const media = MEDIA[file.type];
  if (!media) return NextResponse.json({ error: "Formato no admitido (JPG, PNG, WEBP o PDF)" }, { status: 415 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Dos rechazos que no se arreglan "reintentando": un PDF que en realidad no es PDF y uno con contraseña
  // (Anthropic no procesa PDFs cifrados y devolvía un 400 sin explicación).
  if (media === "application/pdf") {
    const crudo = new TextDecoder("latin1").decode(bytes);
    if (!crudo.includes("%PDF-")) {
      return NextResponse.json({ error: "El archivo no parece un PDF válido: volvé a generarlo o sacale una foto." }, { status: 415 });
    }
    if (/\/Encrypt\b/.test(crudo)) {
      return NextResponse.json({ error: "El PDF tiene contraseña: desbloquealo (Guardar como… sin contraseña) y volvé a subirlo." }, { status: 422 });
    }
  }
  const b64 = Buffer.from(bytes).toString("base64");

  let lector = "anthropic";
  let r = await conAnthropic(apiKey, media, b64);
  if (r.error) {
    const g = await conRespaldo(media, b64);
    if (g?.texto) { r = g; lector = "gemini"; } else if (g) r = { error: `${r.error}. Respaldo con Gemini: ${g.error}` };
  }
  if (!r.texto) return NextResponse.json({ error: r.error ?? "No se pudo leer la lista" }, { status: 502 });

  const lec = interpretar(r.texto);
  if (!lec) return NextResponse.json({ error: "No se pudo interpretar la lista: el documento no tiene renglones legibles." }, { status: 422 });
  if (lec.es_lista === false) return NextResponse.json({ error: "El documento no parece una lista de precios." }, { status: 422 });

  const items = lec.items ?? [];
  // Basura: si más de la mitad de los renglones no tiene una descripción legible, no se abre el cargador con
  // texto inservible (antes llegaban listas enteras marcadas "Inválida" con el binario del archivo como nombre).
  const sinTexto = items.filter((i) => !legible(i.descripcion)).length;
  if (items.length && sinTexto / items.length > 0.5) {
    return NextResponse.json({
      ok: false, rechazar: true,
      motivo: "El archivo no se lee como lista: probá con una foto más nítida o con el PDF original (no una captura).",
    }, { status: 422 });
  }

  const filas = items.filter((i) => i.descripcion && Number(i.precio) > 0);
  // Paso 1: se rechaza por calidad o si no se pueden extraer los requeridos (renglones y fecha de la lista, con la que se arma el Nro).
  const fecha = lec.fecha_lista && /^\d{4}-\d{2}-\d{2}$/.test(lec.fecha_lista) ? lec.fecha_lista : null;
  const faltan = [!filas.length && "renglones", !fecha && "fecha de la lista"].filter(Boolean) as string[];
  if (lec.calidad === "ilegible" || faltan.length) {
    return NextResponse.json({
      ok: false, rechazar: true,
      motivo: lec.calidad === "ilegible" ? "La imagen no se lee con seguridad: subila de nuevo con mejor calidad." : `No se pudo extraer: ${faltan.join(" y ")}.`,
      observaciones: lec.observaciones ?? null,
    }, { status: 422 });
  }
  const csv = filas.map((i) => `${String(i.descripcion).replace(/[;\n\r]/g, " ").trim()};${Number(i.precio)};${(i.codigo ?? "").toString().replace(/[;\n\r]/g, " ").trim()}`).join("\n");
  return NextResponse.json({ ok: true, filas: filas.length, texto: csv, fecha_lista: fecha, calidad: lec.calidad ?? null, precios_con_iva: lec.precios_con_iva ?? null, observaciones: lec.observaciones ?? null, lector });
}
