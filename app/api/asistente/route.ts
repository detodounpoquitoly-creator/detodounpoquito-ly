import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Asistente del administrador. El proveedor de IA sale de IA_PROVEEDOR: groq (default) | grok | anthropic.
// Si la llamada falla, se devuelve el error real (no hay respuestas predefinidas).
const MAX_MENSAJES = 6;
const MAX_CHARS = 1000;

type Mensaje = { role: "user" | "assistant"; content: string };
type Interpretacion = { accion?: string; texto?: string; producto?: string; cantidad?: number; precio?: number };

const SYSTEM =
  "Sos un intérprete de comandos operativos para un Pet Shop. Tu única tarea es convertir el texto del usuario en un JSON estrictamente válido. " +
  'Si el usuario quiere vender, ingresar mercadería, actualizar costo o buscar, devolvé este formato: {"accion": "vender" | "ingresar" | "actualizar_costo" | "buscar", "producto": "nombre", "cantidad": numero, "precio": numero}. ' +
  'Si la intención no es operativa, devolvé {"accion": "chat", "texto": "tu respuesta corta en español rioplatense"}. Respondé solo el JSON.';

function clave(nombres: string[]): string {
  for (const n of nombres) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  throw new Error(`Falta la clave: definí una de estas variables en Vercel: ${nombres.join(", ")}`);
}

async function llamarOpenAICompatible(url: string, key: string, modelo: string, messages: Mensaje[]): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "system", content: SYSTEM }, ...messages],
      response_format: { type: "json_object" },
      temperature: 0.1,
    }),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content ?? "");
}

async function llamarAnthropic(key: string, modelo: string, messages: Mensaje[]): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model: modelo, max_tokens: 400, system: SYSTEM, messages, temperature: 0.1 }),
  });
  if (!res.ok) throw new Error(`api.anthropic.com respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return String(data?.content?.[0]?.text ?? "");
}

async function consultarIA(messages: Mensaje[]): Promise<Interpretacion> {
  const proveedor = (process.env.IA_PROVEEDOR || "groq").trim().toLowerCase();
  let raw: string;
  if (proveedor === "grok") {
    raw = await llamarOpenAICompatible(
      "https://api.x.ai/v1/chat/completions",
      clave(["XAI_API_KEY", "GROK_API_KEY", "Grock_API_Key"]),
      process.env.XAI_MODEL || "grok-3-mini",
      messages,
    );
  } else if (proveedor === "groq") {
    raw = await llamarOpenAICompatible(
      "https://api.groq.com/openai/v1/chat/completions",
      clave(["GROQ_API_KEY"]),
      process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      messages,
    );
  } else if (proveedor === "anthropic") {
    raw = await llamarAnthropic(
      clave(["ANTHROPIC_API_KEY"]),
      process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      messages,
    );
  } else {
    throw new Error(`IA_PROVEEDOR="${proveedor}" no es válido (usar grok, groq o anthropic)`);
  }
  try {
    return JSON.parse(raw) as Interpretacion;
  } catch {
    throw new Error("la IA no devolvió JSON válido");
  }
}

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede usar el chat." }, { status: 403 });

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
    interpretacion = await consultarIA(messages);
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

// TEMPORAL (diagnóstico de modelos Groq disponibles para la cuenta). Se quita después de elegir el modelo.
export async function GET() {
  const { user, rol } = await usuarioActual();
  if (!user || rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const k = process.env.GROQ_API_KEY;
  if (!k) return NextResponse.json({ error: "Falta GROQ_API_KEY" }, { status: 500 });
  const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${k.trim()}` } });
  const d = await r.json().catch(() => ({}));
  return NextResponse.json({ status: r.status, modelos: (d?.data ?? []).map((m: { id: string }) => m.id) });
}
