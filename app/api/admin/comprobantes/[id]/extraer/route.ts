import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { claveTipo } from "@/lib/tipos-comprobante";
import { cuadreItems } from "@/lib/comprobante-cuadre";
import { extractText } from "unpdf";

// Paso 1 de la carga: lee el documento del borrador, decide si es un comprobante o una lista y
// completa proveedor, fecha, tipo, número, importes y renglones.
// Cadena de lectores (el primero que devuelve JSON válido gana):
//   PDF con texto   → Groq texto (gpt-oss, texto extraído con unpdf) → Gemini → Anthropic
//   Imagen          → Groq visión → Gemini → Anthropic
//   PDF escaneado   → Gemini (Groq no acepta PDF como imagen) → Anthropic (document)
// Los efectos (cuenta, stock, costo) se preseleccionan desde regla_impacto_proveedor.
export const maxDuration = 60;

const MODELO_ANTHROPIC = process.env.ANTHROPIC_COMPROBANTES_MODEL || "claude-sonnet-5-5";
const MODELO_GROQ_TEXTO = process.env.GROQ_COMPROBANTES_MODEL || "openai/gpt-oss-20b";
// Groq retiró los Llama 4 de visión (Maverick 03/2026, Scout 07/2026); el multimodal vigente es
// qwen/qwen3.8-27b (docs de deprecaciones de Groq). GROQ_VISION_MODEL pisa el default si está seteado.
const MODELOS_GROQ_VISION = process.env.GROQ_VISION_MODEL ? [process.env.GROQ_VISION_MODEL] : ["qwen/qwen3.8-27b"];
const MODELOS_GEMINI = ["gemini-3.8-flash", "gemini-flash-latest"];
const MEDIA: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };
const TIPOS_OK = [
  "FACTURA_A", "FACTURA_B", "FACTURA_C", "FACTURA_M", "FACTURA_X", "NOTA_CREDITO_A", "NOTA_CREDITO_B", "NOTA_CREDITO_C", "NOTA_CREDITO_X",
  "NOTA_DEBITO_A", "NOTA_DEBITO_B", "NOTA_DEBITO_C", "NOTA_DEBITO_X", "REMITO", "COMPROBANTE_X", "TRANSFERENCIA", "PAGO",
];

const PROMPT = `Sos el lector de documentos de compra de DTup (pet shop argentino). Recibís la imagen o el PDF de UN documento y devolvés SOLO un objeto JSON:
{"tipo_documento":"comprobante|lista|pago|no_valido","tipo_comprobante":"FACTURA_A|FACTURA_B|FACTURA_C|FACTURA_X|NOTA_CREDITO_A|NOTA_CREDITO_B|NOTA_CREDITO_X|NOTA_DEBITO_A|REMITO|PRESUPUESTO_X|TRANSFERENCIA|PAGO|OTRO|null","numero":"PPPP-NNNNNNNN o null","fecha":"YYYY-MM-DD o null","proveedor":{"razon_social":"string o null","cuit":"11 dígitos sin guiones o null"},"subtotal":number,"iva":number,"percepciones":number,"retencion":number,"total":number,"items":[{"codigo":"string o null","descripcion":"string","cantidad":number,"precio_unitario":number,"descuento_pct":number,"descuento_02_pct":number,"descuento_03_pct":number,"importe":number}],"calidad":"buena|dudosa|ilegible","observaciones":"string o null"}
Reglas:
- tipo_documento "lista" si es una lista de precios o catálogo (muchos productos con precio, sin número de comprobante ni total a pagar).
- El proveedor es SIEMPRE el EMISOR del documento, nunca el receptor ni "De Todo Un Poquito" ni "Pino Lee Ann".
- Presupuesto, remito o nota de venta con una X grande: tipo_comprobante "PRESUPUESTO_X" (se unifican como Comprobante X).
- Los importes en pesos van como número (1.234,50 -> 1234.5). Si no hay IVA discriminado, iva 0.
- Descuentos: "descuento_pct" es el primer descuento del renglón y "descuento_02_pct" el segundo (los dos fijos, ambos sobre el precio de lista). "descuento_03_pct" es un descuento ocasional o promo que aparece aparte; si no está, 0. No inventes descuentos y no los sumes en un solo número.
- "retencion": importe retenido en la cabecera (no suma al total); 0 si no hay.
- Transferencias y recibos de pago: tipo_documento "pago", items [], y numero = el número de operación o de comprobante de la transferencia (por ejemplo "N.º de operación de Mercado Pago" o "No Comprobante" del banco), solo dígitos.
- Ignorá anotaciones manuscritas para los importes, salvo que sean el único dato; si dudás, calidad "dudosa" y explicalo en observaciones.
- No inventes datos: si falta un campo usá null o 0.`;

type Linea = { codigo?: string | null; descripcion?: string; cantidad?: number; precio_unitario?: number; descuento_pct?: number; descuento_02_pct?: number; descuento_03_pct?: number; importe?: number };
type Lectura = {
  tipo_documento?: string; tipo_comprobante?: string | null; numero?: string | null; fecha?: string | null;
  proveedor?: { razon_social?: string | null; cuit?: string | null }; subtotal?: number; iva?: number; percepciones?: number; retencion?: number; total?: number;
  items?: Linea[]; calidad?: string; observaciones?: string | null;
};

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

function tipoInterno(t: string | null | undefined): string | null {
  if (!t) return null;
  const c = claveTipo(t);
  if (/^(PRESUPUESTO|NOTA_DE_VENTA|REMITO_X|COMPROBANTE_X)/.test(c)) return "COMPROBANTE_X";
  return TIPOS_OK.includes(c) ? c : null;
}

// --- Lectores (misma forma que en /api/admin/listas/leer: texto o motivo) ---------------------
type RespuestaLector = { texto?: string; error?: string };

function detalleError(cuerpo: unknown): string {
  const error = (cuerpo as { error?: unknown } | null)?.error;
  const mensaje = typeof error === "string"
    ? error
    : (error as { message?: unknown } | null)?.message ?? (cuerpo as { message?: unknown } | null)?.message;
  return typeof mensaje === "string" ? mensaje.replace(/\s+/g, " ").slice(0, 300) : "";
}

function interpretar(texto: string): Lectura | null {
  const desde = texto.indexOf("{"), hasta = texto.lastIndexOf("}");
  if (desde < 0 || hasta <= desde) return null;
  try { return JSON.parse(texto.slice(desde, hasta + 1)) as Lectura; } catch { return null; }
}

const claveGroq = () => process.env.GROQ_API_KEY?.trim() || process.env.Grock_API_Key?.trim() || "";
const conGeminiDisponible = () => !!(process.env.GEMINI_API_KEY?.trim() || (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY));

// Groq con texto ya extraído del PDF (mismo patrón que lib/ciclo-comprobantes.ts).
async function conGroqTexto(clave: string, textoDoc: string): Promise<RespuestaLector> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${clave}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO_GROQ_TEXTO, temperature: 0, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: `Texto del comprobante:\n${textoDoc.slice(0, 12000)}` },
      ],
    }),
  });
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) return { error: `Groq texto respondió ${res.status}${detalleError(cuerpo) ? `: ${detalleError(cuerpo)}` : ""}` };
  const texto = String((cuerpo as { choices?: { message?: { content?: string } }[] } | null)?.choices?.[0]?.message?.content ?? "");
  return texto ? { texto } : { error: "Groq texto no devolvió texto" };
}

// Groq con la imagen (API compatible con OpenAI). Los PDF no van por acá: Groq no los acepta como imagen.
// Prueba los modelos de visión en orden (algunos fueron retirados: 400/404 → siguiente).
async function conGroqVision(clave: string, media: string, b64: string): Promise<RespuestaLector> {
  // Groq rechaza las imágenes en base64 de más de 4 MB («Request too large»): no se manda y sigue otro lector.
  // La pantalla de carga ya achica las fotos; esto cubre archivos viejos o traídos de Drive.
  if (b64.length > 3_900_000) return { error: "Groq visión: la imagen es muy pesada para Groq, sigue otro lector" };
  let ultimo = "";
  const fallosVision: string[] = [];
  for (const modelo of MODELOS_GROQ_VISION) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${clave}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: modelo, temperature: 0,
        messages: [
          { role: "system", content: PROMPT },
          { role: "user", content: [
            { type: "text", text: "Leé el documento y devolvé el JSON." },
            { type: "image_url", image_url: { url: `data:${media};base64,${b64}` } },
          ] },
        ],
      }),
    });
    const cuerpo: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      ultimo = `Groq visión (${modelo}) respondió ${res.status}${detalleError(cuerpo) ? `: ${detalleError(cuerpo)}` : ""}`;
      fallosVision.push(ultimo);
      if (res.status === 400 || res.status === 404 || res.status === 429) continue;
      return { error: fallosVision.join(" | ") };
    }
    const texto = String((cuerpo as { choices?: { message?: { content?: string } }[] } | null)?.choices?.[0]?.message?.content ?? "");
    if (texto) return { texto };
    ultimo = `Groq visión (${modelo}) no devolvió texto`;
    fallosVision.push(ultimo);
  }
  return { error: fallosVision.join(" | ") || ultimo || "Groq visión no devolvió texto" };
}

// Gemini directo (si GEMINI_API_KEY es secret del entorno) — mismo criterio que en listas/leer.
async function leerConGeminiDirecto(apiKey: string, media: string, b64: string): Promise<RespuestaLector> {
  let ultimo = "";
  for (const modelo of MODELOS_GEMINI) {
    const moderno = /2\.5|3\.|latest/.test(modelo);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: media, data: b64 } }, { text: "Leé el documento y devolvé el JSON." }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 16000, responseMimeType: "application/json", ...(moderno ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      }),
    });
    const cuerpo: unknown = await r.json().catch(() => null);
    if (!r.ok) {
      ultimo = `Gemini respondió ${r.status}${detalleError(cuerpo) ? `: ${detalleError(cuerpo)}` : ""}`;
      if (r.status === 400 || r.status === 404) continue;
      return { error: ultimo };
    }
    const partes = (cuerpo as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null)?.candidates?.[0]?.content?.parts ?? [];
    const texto = partes.map((p) => p.text ?? "").join("");
    if (texto) return { texto };
    ultimo = "Gemini no devolvió texto";
  }
  return { error: ultimo || "Gemini no devolvió texto" };
}

// Gemini vía la Edge Function `leer-documento` (ya tiene la clave; se reintenta una vez ante el reciclado 546).
async function conGemini(media: string, b64: string): Promise<RespuestaLector | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) return leerConGeminiDirecto(apiKey, media, b64);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  let motivo = "";
  for (let intento = 1; intento <= 2; intento++) {
    const r = await fetch(`${url}/functions/v1/leer-documento`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${clave}` },
      body: JSON.stringify({ mime: media, base64: b64, system: PROMPT }),
    });
    const cuerpo: unknown = await r.json().catch(() => null);
    const texto = (cuerpo as { texto?: unknown } | null)?.texto;
    if (r.ok && typeof texto === "string" && texto) return { texto };
    motivo = `Gemini respondió ${r.status}${detalleError(cuerpo) ? `: ${detalleError(cuerpo)}` : ""}`;
    if (r.status < 500 || intento === 2) break;
  }
  return { error: motivo || "Gemini no devolvió texto" };
}

async function conAnthropic(apiKey: string, media: string, b64: string): Promise<RespuestaLector> {
  const bloque = media === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: media, data: b64 } }
    : { type: "image", source: { type: "base64", media_type: media, data: b64 } };
  const enviar = (maxTokens: number) => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO_ANTHROPIC, max_tokens: maxTokens, system: PROMPT, messages: [{ role: "user", content: [bloque, { type: "text", text: "Leé el documento y devolvé el JSON." }] }] }),
  });
  let res = await enviar(16000);
  let cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok && res.status === 400 && /max_tokens/i.test(detalleError(cuerpo))) {
    res = await enviar(4096);
    cuerpo = await res.json().catch(() => null);
  }
  if (!res.ok) return { error: `Anthropic respondió ${res.status}${detalleError(cuerpo) ? `: ${detalleError(cuerpo)}` : ""}` };
  const texto = ((cuerpo as { content?: { type: string; text?: string }[] } | null)?.content ?? [])
    .filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
  return texto ? { texto } : { error: "Anthropic no devolvió texto" };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // «mantener»: el tipo y los efectos se eligieron en la carga (bloque 4): la lectura no los pisa.
  let cuerpo: { mantener?: boolean } | null = null;
  try { cuerpo = (await req.json()) as { mantener?: boolean } | null; } catch { /* sin cuerpo */ }
  const mantener = cuerpo?.mantener === true;

  // Lectores disponibles: Groq (clave del entorno), Gemini (directo o Edge Function) y Anthropic.
  const groqKey = claveGroq();
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const hayGemini = !!conGeminiDisponible();
  if (!groqKey && !anthropicKey && !hayGemini) {
    return NextResponse.json({ error: "Falta configuración de lector en el servidor (GROQ_API_KEY, Gemini o ANTHROPIC_API_KEY): el borrador queda vacío para completar a mano." }, { status: 503 });
  }

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  const { data: comp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  if (comp.estado !== "BORRADOR") return NextResponse.json({ error: "Solo se lee un borrador" }, { status: 409 });
  if (!comp.imagen_path) return NextResponse.json({ error: "El borrador no tiene archivo" }, { status: 422 });

  // 1) Descargar el documento y leerlo con la cadena Groq → Gemini → Anthropic.
  const dl = await supabaseAdmin().storage.from("comprobantes").download(comp.imagen_path);
  if (dl.error || !dl.data) return NextResponse.json({ error: dl.error?.message ?? "No se pudo leer el archivo" }, { status: 500 });
  const ext = String(comp.imagen_path).split(".").pop()?.toLowerCase() ?? "";
  const media = MEDIA[ext];
  if (!media) return NextResponse.json({ error: "Formato no admitido" }, { status: 415 });
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  if (media === "application/pdf") {
    const crudo = new TextDecoder("latin1").decode(bytes);
    if (!crudo.includes("%PDF-")) {
      return NextResponse.json({ error: "El archivo no parece un PDF válido: volvé a subirlo o sacale una foto." }, { status: 415 });
    }
    if (/\/Encrypt\b/.test(crudo)) {
      return NextResponse.json({ error: "El PDF tiene contraseña: desbloquealo (Guardar como… sin contraseña) y volvé a subirlo." }, { status: 422 });
    }
  }
  const b64 = Buffer.from(bytes).toString("base64");

  const fallos: string[] = [];
  let lectorUsado = "";
  // Cada lectura de comprobante con renglones se valida contra su subtotal (suma de ítems ≈ subtotal,
  // con la tolerancia de bonificaciones de cuadreItems). Si quedó incompleta (ej. Groq texto perdió
  // renglones del final), no se acepta y sigue la cadena; si ninguna cuadra, gana la más completa.
  let elegida: { lector: string; lec: Lectura } | null = null;
  const candidatas: { lector: string; lec: Lectura; diff: number }[] = [];
  const probar = async (lector: string, fn: () => Promise<RespuestaLector>) => {
    if (elegida) return;
    const r: RespuestaLector = await fn().catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
    const lec = r.texto ? interpretar(r.texto) : null;
    if (!lec) { fallos.push(`${lector}: ${r.error ?? "sin JSON válido"}`); return; }
    const itemsLec = lec.items ?? [];
    const subtotalLec = r2(lec.subtotal != null ? n(lec.subtotal) : n(lec.total) - n(lec.iva) - n(lec.percepciones));
    // Ojo: Groq texto puede rotular "factura" en vez de "comprobante" — se valida igual.
    const esComprobante = ["comprobante", "factura"].includes(String(lec.tipo_documento ?? "").toLowerCase());
    if (!esComprobante || !itemsLec.length || !(subtotalLec > 0)) {
      elegida = { lector, lec };
      return;
    }
    const cuadre = cuadreItems(itemsLec.map((i) => ({
      importe: n(i.importe) || n(i.cantidad) * n(i.precio_unitario) * (1 - n(i.descuento_pct) / 100),
      dto: n(i.descuento_pct),
    })), subtotalLec);
    const totalLec = n(lec.total);
    const totalDif = totalLec > 0 ? Math.abs(subtotalLec + n(lec.iva) + n(lec.percepciones) - totalLec) : 0;
    candidatas.push({ lector, lec, diff: Math.abs(cuadre.suma - subtotalLec) + totalDif });
    if (cuadre.ok && totalDif <= Math.max(1, totalLec * 0.005)) { elegida = { lector, lec }; return; }
    fallos.push(`${lector}: lectura incompleta (suma de ítems ${cuadre.suma} vs subtotal ${subtotalLec}; subtotal+IVA+perc vs total difiere ${r2(totalDif)})`);
  };

  if (media === "application/pdf") {
    // PDF con capa de texto: Groq lee el texto (sin OCR). Escaneado: sigue Gemini/Anthropic.
    let textoDoc = "";
    if (groqKey) {
      try { textoDoc = String((await extractText(bytes, { mergePages: true }))?.text ?? "").replace(/\s+/g, " ").trim(); }
      catch { textoDoc = ""; }
      if (textoDoc.length >= 20) await probar("groq texto", () => conGroqTexto(groqKey, textoDoc));
    }
  } else if (groqKey) {
    await probar("groq visión", () => conGroqVision(groqKey, media, b64));
  }
  if (hayGemini) await probar("gemini", async () => (await conGemini(media, b64)) ?? { error: "Gemini no configurado" });
  if (anthropicKey) await probar("anthropic", () => conAnthropic(anthropicKey, media, b64));

  if (!elegida && candidatas.length) {
    elegida = candidatas.reduce((a, b) => (b.diff < a.diff ? b : a));
    fallos.push(`se usó la lectura más completa (${elegida.lector})`);
  }
  if (!elegida) {
    return NextResponse.json({ error: `No se pudo leer el documento. ${fallos.join(". ")}` }, { status: 502 });
  }
  lectorUsado = elegida.lector;
  console.log(`Extraer: comprobante ${idComp} leído con ${lectorUsado}${fallos.length ? ` (antes falló: ${fallos.join(" · ")})` : ""}`);
  const lec = elegida.lec;

  // 2) Lista de precios: tiene su propio proceso, acá no se escribe nada.
  if (lec.tipo_documento === "lista") return NextResponse.json({ ok: true, documento: "lista", calidad: lec.calidad ?? null });
  if (lec.tipo_documento === "no_valido") return NextResponse.json({ ok: false, documento: "no_valido", rechazar: true, motivo: lec.observaciones ?? "Documento no legible" });

  // 3) Datos requeridos.
  const tipo = tipoInterno(lec.tipo_comprobante) ?? (lec.tipo_documento === "pago" ? "TRANSFERENCIA" : null);
  const fecha = lec.fecha && /^\d{4}-\d{2}-\d{2}$/.test(lec.fecha) ? lec.fecha : null;
  // En una transferencia el número es el de operación; si no se lee, falta el requerido (no se inventa un ID del sistema).
  const numero = lec.numero?.trim() || null;
  const total = r2(n(lec.total));
  const iva = r2(n(lec.iva)), perc = r2(n(lec.percepciones)), ret = r2(n(lec.retencion));
  const subtotal = r2(lec.subtotal != null ? n(lec.subtotal) : total - iva - perc);
  const faltan = [!tipo && "tipo", !numero && "número", !fecha && "fecha", !(total > 0) && "total"].filter(Boolean) as string[];

  const { data: prov } = await sb.from("proveedores").select("razon_social,cuit").eq("id_proveedor", comp.id_proveedor).maybeSingle();
  const cuitDoc = (lec.proveedor?.cuit ?? "").replace(/\D/g, "");
  const cuitProv = (prov?.cuit ?? "").replace(/\D/g, "");
  const avisos: string[] = [];
  if (cuitDoc && cuitProv && cuitDoc !== cuitProv) avisos.push(`El CUIT del documento (${cuitDoc}) no coincide con el del proveedor elegido (${cuitProv}).`);
  if (lec.calidad && lec.calidad !== "buena") avisos.push(`Calidad ${lec.calidad}: revisá los datos${lec.observaciones ? ` (${lec.observaciones})` : ""}.`);

  // 4) Efectos desde la regla del proveedor para ese tipo (salvo que se hayan elegido en la carga).
  let efectos: { cta: boolean; stock: boolean; costo: boolean } | null = null;
  let efectosRegla: { efecto_cta_cte: string; efecto_stock: string; efecto_costo: string } | null = null;
  if (mantener) {
    if (tipo && tipo !== comp.tipo_comprobante) avisos.push(`El documento parece ${tipo.replace(/_/g, " ")}, pero se cargó como ${String(comp.tipo_comprobante).replace(/_/g, " ")}: quedó lo que elegiste.`);
  } else if (tipo) {
    const { data: regla } = await sb.from("regla_impacto_proveedor").select("accion_cta_cte,accion_stock,accion_costo")
      .eq("id_proveedor", comp.id_proveedor).eq("tipo_comprobante", tipo).maybeSingle();
    if (regla && regla.accion_cta_cte != null) {
      efectos = { cta: regla.accion_cta_cte !== "sin_accion", stock: regla.accion_stock !== "sin_accion", costo: regla.accion_costo !== "sin_accion" };
      // Se escriben también los efecto_*: si no, el borrador conserva los del tipo provisorio (FACTURA_A)
      // y las tildes muestran la regla equivocada.
      efectosRegla = { efecto_cta_cte: regla.accion_cta_cte, efecto_stock: regla.accion_stock ?? "sin_accion", efecto_costo: regla.accion_costo ?? "sin_accion" };
    } else avisos.push("No hay regla de efectos para este proveedor y tipo: elegilos a mano.");
  }

  // 5) Guardar la cabecera (solo lo que se pudo leer).
  const cab: Record<string, unknown> = { subtotal, total_iva: iva, total_percepciones: perc, total_comprobante: total };
  if (ret > 0) cab.retenciones = ret;
  if (tipo && !mantener) cab.tipo_comprobante = tipo;
  if (numero) cab.numero_comprobante = numero;
  if (fecha) cab.fecha_comprobante = fecha;
  if (efectos) Object.assign(cab, { imputa_cta_cte: efectos.cta, imputa_stock: efectos.stock, imputa_costo: efectos.costo });
  if (efectosRegla) Object.assign(cab, efectosRegla);
  const up = await sb.from("comprobantes_compra").update(cab).eq("id_comprobante", idComp);
  if (up.error) {
    // Factura repetida: lo bloquea el trigger (23505 o el control por número) aunque ya esté aprobada.
    const dup = up.error.code === "23505" || /ya está cargada/i.test(up.error.message);
    if (!dup) return NextResponse.json({ error: up.error.message }, { status: 500 });
    // Se busca el comprobante existente (mismo proveedor y mismo número, comparando solo los dígitos)
    // para poder abrirlo en vez de dejar un borrador vacío que nunca se podrá guardar.
    const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "").replace(/^0+/, "");
    const numLeido = digitos(numero);
    const { data: candidatos } = await sb.from("comprobantes_compra")
      .select("id_comprobante,numero_comprobante,estado")
      .eq("id_proveedor", comp.id_proveedor).neq("id_comprobante", idComp);
    const existente = numLeido
      ? (candidatos ?? []).find((c) => digitos(c.numero_comprobante) === numLeido) ?? null
      : null;
    return NextResponse.json({
      error: up.error.message, duplicado: true,
      id_existente: existente?.id_comprobante ?? null, estado_existente: existente?.estado ?? null,
      numero: existente?.numero_comprobante ?? numero,
    }, { status: 409 });
  }

  // 6) Renglones, vinculados con el mapeo del proveedor.
  const lineas = (lec.items ?? []).filter((l) => l.descripcion && n(l.cantidad) > 0);
  let vinculados = 0;
  if (lineas.length) {
    const { data: alias } = await sb.from("alias_producto_proveedor").select("descripcion_original,id_producto").eq("id_proveedor", comp.id_proveedor);
    const mapa = new Map((alias ?? []).map((a) => [norm(String(a.descripcion_original)), Number(a.id_producto)]));
    const filas = lineas.map((l) => {
      const idProd = mapa.get(norm(String(l.descripcion))) ?? null;
      if (idProd) vinculados++;
      const cantidad = n(l.cantidad), precio = n(l.precio_unitario), dto = Math.min(99.99, Math.max(0, n(l.descuento_pct)));
      const dto2 = Math.min(99.99, Math.max(0, n(l.descuento_02_pct)));
      const dto3 = Math.min(99.99, Math.max(0, n(l.descuento_03_pct)));
      return {
        id_comprobante: idComp, id_producto: idProd, codigo_proveedor: l.codigo ?? null, descripcion_original: String(l.descripcion).slice(0, 250),
        cantidad, precio_unitario: precio, descuento_pct: dto, descuento_02_pct: dto2, descuento_03_pct: dto3,
        importe_total: r2(n(l.importe) || cantidad * precio * (1 - dto / 100)),
        estado_coincidencia: idProd ? "COINCIDE" : "PENDIENTE", iva_pct: iva > 0 && subtotal > 0 ? Math.round((iva / subtotal) * 100) : 0,
      };
    });
    await sb.from("items_compra").delete().eq("id_comprobante", idComp);
    let ins = await sb.from("items_compra").insert(filas);
    // Si la base todavía no tiene Dto2/Dto3 (migración 20261207 sin correr), se cargan las filas sin esas columnas.
    if (ins.error && (ins.error.code === "42703" || ins.error.code === "PGRST204")) {
      const sinDtos = filas.map((f) => {
        const c: Record<string, unknown> = { ...f };
        delete c.descuento_02_pct;
        delete c.descuento_03_pct;
        return c;
      });
      ins = await sb.from("items_compra").insert(sinDtos);
    }
    if (ins.error) avisos.push(`No se guardaron los renglones: ${ins.error.message}`);
  }

  await sb.from("auditoria").insert({
    modulo: "COMPRAS", accion: "LEER_DOCUMENTO", usuario_responsable: "lector",
    descripcion: `Comprobante ${idComp}: ${tipo ?? "sin tipo"} ${numero ?? "sin número"}, ${lineas.length} renglones (${vinculados} vinculados), leído con ${lectorUsado}`,
  });

  return NextResponse.json({
    ok: faltan.length === 0, documento: "comprobante", faltan, avisos, rechazar: faltan.length > 0 && lec.calidad === "ilegible",
    tipo, numero, fecha, total, renglones: lineas.length, vinculados, efectos, lector: lectorUsado,
  });
}
