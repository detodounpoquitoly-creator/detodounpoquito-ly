import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Chat del asistente (solo administrador). La clave de Gemini vive únicamente en el servidor (GEMINI_API_KEY).
// Solo lectura: el modelo no ejecuta acciones; recibe un resumen de pendientes calculado acá.
const MODELO = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const MAX_MENSAJES = 6;
const MAX_CHARS = 1000;

export async function POST(req: NextRequest) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "Falta cargar GEMINI_API_KEY en Vercel (y redeployar)." }, { status: 503 });

  const { sb, user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede usar el chat." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const entrada: { rol?: string; texto?: string }[] = Array.isArray(body?.mensajes) ? body.mensajes : [];
  const contents = entrada
    .slice(-MAX_MENSAJES)
    .map((m) => ({ role: m.rol === "model" ? "model" : "user", parts: [{ text: String(m.texto ?? "").slice(0, MAX_CHARS) }] }))
    .filter((m) => m.parts[0].text.trim());
  if (!contents.length || contents[contents.length - 1].role !== "user") {
    return NextResponse.json({ error: "Escribí una pregunta." }, { status: 400 });
  }

  // Resumen de pendientes (mismos datos del asistente, solo conteos).
  const cnt = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [pedidos, propuestas, inactivos, ofertasVencidas, negativos] = await Promise.all([
    cnt(sb.from("ventas").select("*", { count: "exact", head: true }).eq("canal", "WEB").eq("estado", "PENDIENTE")),
    cnt(sb.from("propuestas_compra").select("*", { count: "exact", head: true }).eq("estado", "PENDIENTE")),
    cnt(sb.from("productos").select("*", { count: "exact", head: true }).eq("estado", "INACTIVO")),
    cnt(sb.from("ofertas").select("*", { count: "exact", head: true }).eq("activa", true).lt("hasta", new Date().toISOString())),
    cnt(sb.from("productos").select("*", { count: "exact", head: true }).lt("stock_actual", 0)),
  ]);
  const { data: prods } = await sb.from("productos").select("stock_actual,stock_minimo").eq("estado", "ACTIVO").gt("stock_minimo", 0).limit(2000);
  const bajoStock = (prods ?? []).filter((p) => Number(p.stock_actual) <= Number(p.stock_minimo)).length;

  const sistema =
    "Sos el asistente del administrador de 'DE TODO \"un poquito\"', un pet shop de venta por mayor y menor en Villa Gobernador Gálvez, Santa Fe, Argentina. " +
    "Respondé en español rioplatense, corto y directo, sin inventar datos. No ejecutás acciones: solo orientás. Si no sabés algo o falta información, decilo. " +
    `Pendientes de hoy: ${pedidos} pedidos web pendientes, ${bajoStock} productos en o bajo el stock mínimo, ${propuestas} propuestas de compra por revisar, ` +
    `${ofertasVencidas} ofertas vencidas todavía activas, ${inactivos} productos inactivos por revisar, ${negativos} productos con stock negativo (se vende aunque el stock sea 0; el negativo es un aviso para ajustar o ingresar mercadería).`;

  let r: Response;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents,
        generationConfig: { maxOutputTokens: 600, temperature: 0.3 },
      }),
    });
  } catch {
    return NextResponse.json({ error: "No pudimos comunicarnos con Gemini. Probá de nuevo." }, { status: 502 });
  }
  if (!r.ok) {
    const msg =
      r.status === 400 || r.status === 403 ? "Gemini rechazó la clave: revisá que GEMINI_API_KEY sea válida." :
      r.status === 429 ? "Se alcanzó el límite de uso de Gemini. Esperá un momento." :
      `Gemini devolvió un error (${r.status}).`;
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  const j = await r.json();
  const texto: string = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  if (!texto.trim()) return NextResponse.json({ error: "Gemini no devolvió respuesta. Probá reformular." }, { status: 502 });
  return NextResponse.json({ texto });
}
