import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Chat del asistente (solo administrador). Usa Claude API.
// Solo lectura: el modelo no ejecuta acciones; recibe un resumen de pendientes calculado acá.
const MAX_MENSAJES = 6;
const MAX_CHARS = 1000;

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta cargar ANTHROPIC_API_KEY en Vercel." }, { status: 503 });

  const { sb, user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede usar el chat." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const entrada: { rol?: string; texto?: string }[] = Array.isArray(body?.mensajes) ? body.mensajes : [];
  const messages = entrada
    .slice(-MAX_MENSAJES)
    .map((m) => ({ role: m.rol === "model" ? "assistant" : "user", content: String(m.texto ?? "").slice(0, MAX_CHARS) }))
    .filter((m) => m.content.trim());
  if (!messages.length || messages[messages.length - 1].role !== "user") {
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

  const system =
    "Sos el asistente del administrador de 'DE TODO \"un poquito\"', un pet shop de venta por mayor y menor en Villa Gobernador Gálvez, Santa Fe, Argentina. " +
    "Respondé en español rioplatense, corto y directo, sin inventar datos. No ejecutás acciones: solo orientás. Si no sabés algo o falta información, decilo. " +
    `Pendientes de hoy: ${pedidos} pedidos web pendientes, ${bajoStock} productos en o bajo el stock mínimo, ${propuestas} propuestas de compra por revisar, ` +
    `${ofertasVencidas} ofertas vencidas todavía activas, ${inactivos} productos inactivos por revisar, ${negativos} productos con stock negativo.`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "content-type": "application/json", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 300,
        system,
        messages,
      }),
    });

    if (!r.ok) {
      const msg =
        r.status === 401 ? "API key de Claude inválida." :
        r.status === 429 ? "Se alcanzó el límite de uso. Esperá un momento." :
        `Error en Claude API (${r.status}).`;
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    const j = await r.json();
    const texto: string = j?.content?.[0]?.text ?? "";
    if (!texto.trim()) return NextResponse.json({ error: "Claude no devolvió respuesta. Probá reformular." }, { status: 502 });
    return NextResponse.json({ texto });
  } catch (e) {
    return NextResponse.json({ error: "Error comunicándose con Claude API." }, { status: 502 });
  }
}
