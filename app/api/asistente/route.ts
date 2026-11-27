import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { tablaAsistente } from "@/lib/asistente";
import { herramientasPara, ejecutarHerramienta, type Cliente, type Propuesta, type Enlace, type Quien } from "@/lib/asistente-tools";

// Asistente del administrador. El proveedor de IA sale de IA_PROVEEDOR: groq (default) | grok | anthropic.
// Si la llamada falla, se devuelve el error real (no hay respuestas predefinidas).
const MAX_MENSAJES = 6;
const MAX_CHARS = 1000;

type Mensaje = { role: "user" | "assistant"; content: string };
type Interpretacion = { accion?: string; texto?: string; producto?: string; cantidad?: number; precio?: number };

const SYSTEM =
  "Sos un intérprete de comandos operativos para un Pet Shop. Tu única tarea es convertir el texto del usuario en un JSON estrictamente válido. " +
  'Si el usuario quiere vender, ingresar mercadería, actualizar costo o buscar, devolvé este formato: {"accion": "vender" | "ingresar" | "actualizar_costo" | "buscar", "producto": "nombre", "cantidad": numero, "precio": numero}. ' +
  'Si la intención no es operativa, devolvé {"accion": "chat", "texto": "tu respuesta corta en español rioplatense"}. Respondé SOLO el JSON, sin texto antes ni después.';

// Lo que el administrador le enseñó (comandos aprobados e instrucciones) se suma al prompt, acotado en tamaño.
const MAX_ENTRENAMIENTO = 4000;
async function entrenamiento(sb: unknown): Promise<string> {
  const [c, i] = await Promise.all([
    tablaAsistente(sb, "asistente_comandos").select("frase,accion,accion_tipo,parametros").eq("estado", "aprobado").order("created_at", { ascending: false }).limit(60).then((r) => r) as unknown as Promise<{ data: { frase: string; accion: string | null; parametros: unknown }[] | null }>,
    tablaAsistente(sb, "asistente_instrucciones").select("titulo,texto").order("created_at", { ascending: false }).limit(20).then((r) => r) as unknown as Promise<{ data: { titulo: string; texto: string }[] | null }>,
  ]);
  const lineas = [
    ...(i.data ?? []).map((x) => `- ${x.titulo}: ${x.texto}`),
    ...(c.data ?? []).map((x) => `- Si dice "${x.frase}": ${x.accion ?? "sin descripción"} ${JSON.stringify(x.parametros ?? {})}`),
  ];
  if (!lineas.length) return "";
  return ("\n\nLo que el administrador te enseñó (tenelo en cuenta al interpretar):\n" + lineas.join("\n")).slice(0, MAX_ENTRENAMIENTO);
}

function clave(nombres: string[]): string {
  for (const n of nombres) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  throw new Error(`Falta la clave: definí una de estas variables en Vercel: ${nombres.join(", ")}`);
}

async function llamarOpenAICompatible(url: string, key: string, modelo: string, messages: Mensaje[], system: string): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "system", content: system }, ...messages],
      response_format: { type: "json_object" },
      temperature: 0.1,
    }),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content ?? "");
}

type Imagen = { tipo: string; datos: string };
const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp"];

async function llamarAnthropic(key: string, modelo: string, messages: Mensaje[], system: string, imagen?: Imagen): Promise<string> {
  // La imagen (si hay) se adjunta al último mensaje del usuario.
  const msgs = messages.map((m, i) => imagen && i === messages.length - 1
    ? { role: m.role, content: [{ type: "image", source: { type: "base64", media_type: imagen.tipo, data: imagen.datos } }, { type: "text", text: m.content }] }
    : m);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model: modelo, max_tokens: 1500, system, messages: msgs }),
  });
  if (!res.ok) throw new Error(`api.anthropic.com respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const bloques: { type?: string; text?: string }[] = data?.content ?? [];
  return bloques.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n");
}

// Tool calling (Groq / Grok, API compatible con OpenAI): el modelo pide herramientas, el servidor las ejecuta
// y el modelo contesta con datos reales. Máximo 3 vueltas. Nada se escribe: preparar_venta solo propone.
const SYSTEM_HERRAMIENTAS =
  "Sos el asistente de un Pet Shop, hablás en español rioplatense y respondés corto y concreto. " +
  "Para cómo hacer algo en el panel usá consultar_ayuda. Escribí texto plano: sin Markdown, sin asteriscos y sin direcciones web (el enlace lo agrega la pantalla). Para stock, precios, saldos de proveedores o ventas SIEMPRE usá las herramientas: nunca inventes datos. " +
  "Si una herramienta no devuelve datos, decilo tal cual. Para vender usá preparar_venta (no registra nada; el administrador confirma).";

async function responderConHerramientas(sb: unknown, quien: Quien, url: string, key: string, modelo: string, messages: Mensaje[], extra: string): Promise<{ texto: string; propuesta?: Propuesta; enlace?: Enlace }> {
  let enlace: Enlace | undefined;
  type Msg = Record<string, unknown>;
  const conv: Msg[] = [{ role: "system", content: SYSTEM_HERRAMIENTAS + extra }, ...messages];
  let propuesta: Propuesta | undefined;
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: modelo, messages: conv, tools: herramientasPara(quien), tool_choice: vuelta < 3 ? "auto" : "none", temperature: 0.1 }),
    });
    if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const msg = (await res.json())?.choices?.[0]?.message as { content?: string; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } | undefined;
    const llamadas = msg?.tool_calls ?? [];
    if (!llamadas.length) return { texto: String(msg?.content ?? "").replace(/\*\*/g, "").replace(/<?https?:\/\/[^\s>]+>?/g, "").trim() || "No tengo una respuesta para eso.", propuesta, enlace };
    conv.push({ role: "assistant", content: msg?.content ?? "", tool_calls: llamadas });
    for (const l of llamadas) {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(l.function.arguments || "{}"); } catch { /* argumentos inválidos: la herramienta pedirá los datos */ }
      const r = await ejecutarHerramienta(sb as Cliente, l.function.name, args, quien);
      if (r.propuesta) propuesta = r.propuesta;
      if (r.enlace) enlace = r.enlace;
      conv.push({ role: "tool", tool_call_id: l.id, content: JSON.stringify(r.resultado).slice(0, 3000) });
    }
  }
  return { texto: "No pude completar la consulta.", propuesta };
}

async function consultarIA(messages: Mensaje[], system: string, imagen?: Imagen): Promise<Interpretacion> {
  // Leer imágenes solo lo hace Anthropic; sin imagen se respeta IA_PROVEEDOR.
  const proveedor = imagen ? "anthropic" : (process.env.IA_PROVEEDOR || "groq").trim().toLowerCase();
  let raw: string;
  if (proveedor === "grok") {
    raw = await llamarOpenAICompatible(
      "https://api.x.ai/v1/chat/completions",
      clave(["XAI_API_KEY", "GROK_API_KEY", "Grock_API_Key"]),
      process.env.XAI_MODEL || "grok-3-mini",
      messages,
      system,
    );
  } else if (proveedor === "groq") {
    raw = await llamarOpenAICompatible(
      "https://api.groq.com/openai/v1/chat/completions",
      clave(["GROQ_API_KEY", "Grock_API_Key"]),
      process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      messages,
      system,
    );
  } else if (proveedor === "anthropic") {
    raw = await llamarAnthropic(
      clave(["ANTHROPIC_API_KEY"]),
      process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      messages,
      system,
      imagen,
    );
  } else {
    throw new Error(`IA_PROVEEDOR="${proveedor}" no es válido (usar grok, groq o anthropic)`);
  }
  try {
    return JSON.parse(raw) as Interpretacion;
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]) as Interpretacion;
      } catch {
        /* cae al error de abajo */
      }
    }
    throw new Error(`la IA no devolvió JSON válido (respuesta: "${raw.slice(0, 150)}")`);
  }
}

export async function POST(req: NextRequest) {
  const { sb, user, rol, permisos } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") return NextResponse.json({ error: "No tenés permiso para usar el asistente." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const entrada: { rol?: string; texto?: string }[] = Array.isArray(body?.mensajes) ? body.mensajes : [];
  const messages: Mensaje[] = entrada
    .slice(-MAX_MENSAJES)
    .map((m) => ({ role: m.rol === "model" ? "assistant" : "user", content: String(m.texto ?? "").slice(0, MAX_CHARS) }) as Mensaje)
    .filter((m) => m.content.trim());

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Escribí una pregunta." }, { status: 400 });
  }

  let interpretacion: Interpretacion;
  try {
    const extra = await entrenamiento(sb).catch(() => "");
    const im = body?.imagen;
    const imagen: Imagen | undefined = im && TIPOS_IMAGEN.includes(im.tipo) && typeof im.datos === "string" && im.datos.length < 5_000_000 ? { tipo: im.tipo, datos: im.datos } : undefined;
    // Sin imagen y con Groq/Grok: tool calling con datos reales.
    const proveedor = (process.env.IA_PROVEEDOR || "groq").trim().toLowerCase();
    if (!imagen && (proveedor === "groq" || proveedor === "grok")) {
      const r = proveedor === "grok"
        ? await responderConHerramientas(sb, { rol, permisos }, "https://api.x.ai/v1/chat/completions", clave(["XAI_API_KEY", "GROK_API_KEY", "Grock_API_Key"]), process.env.XAI_MODEL || "grok-3-mini", messages, extra)
        : await responderConHerramientas(sb, { rol, permisos }, "https://api.groq.com/openai/v1/chat/completions", clave(["GROQ_API_KEY", "Grock_API_Key"]), process.env.GROQ_MODEL || "openai/gpt-oss-20b", messages, extra);
      return NextResponse.json({ texto: r.texto, propuesta: r.propuesta, enlace: r.enlace });
    }
    interpretacion = await consultarIA(messages, SYSTEM + extra, imagen);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Asistente: fallo de IA:", msg.slice(0, 300));
    return NextResponse.json({ error: `El asistente no pudo responder: ${msg}` }, { status: 502 });
  }

  if (interpretacion.accion === "chat") {
    return NextResponse.json({ texto: interpretacion.texto ?? "" });
  }
  return NextResponse.json({
    accion: interpretacion.accion,
    producto: interpretacion.producto,
    cantidad: interpretacion.cantidad,
    precio: interpretacion.precio,
    texto: `Entendido. Voy a procesar la acción de ${interpretacion.accion} para ${interpretacion.producto}.`,
  });
}

