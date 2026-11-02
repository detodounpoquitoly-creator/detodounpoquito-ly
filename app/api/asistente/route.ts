import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Asistente del administrador.
// Implementa una capa de inteligencia con Groq LLM para interpretar intenciones,
// manteniendo un fallback local basado en reglas para garantizar disponibilidad total.
const MAX_MENSAJES = 6;
const MAX_CHARS = 1000;

export async function POST(req: NextRequest) {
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

  const ultimoMensaje = messages[messages.length - 1].content.toLowerCase();

  // 1. INTENTO DE PROCESAMIENTO CON GROQ (LLM)
  const groqKey = process.env.GROQ_API_KEY || process.env.Grock_API_Key;

  if (groqKey) {
    try {
      const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${groqKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          messages: [
            {
              role: "system",
              content: "Sos un intérprete de comandos operativos para un Pet Shop. Tu única tarea es convertir el texto del usuario en un JSON estrictamente válido. " +
                       "Si el usuario quiere vender, ingresar mercadería, actualizar costo o buscar, devolvé este formato: " +
                       '{"accion": "vender" | "ingresar" | "actualizar_costo" | "buscar", "producto": "nombre", "cantidad": numero, "precio": numero}. ' +
                       "Si la intención no la es operativa, devolvé un JSON con { \"accion\": \"chat\", \"texto\": \"tu respuesta corta en español rioplatense\" }."
            },
            ...messages
          ],
          response_format: { type: "json_object" },
          temperature: 0.1,
        }),
      });

      if (groqRes.ok) {
        const groqData = await groqRes.json();
        const content = JSON.parse(groqData.choices[0].message.content);

        if (content.accion === "chat") {
          return NextResponse.json({ texto: content.texto });
        }

        return NextResponse.json({
          accion: content.accion,
          producto: content.producto,
          cantidad: content.cantidad,
          precio: content.precio,
          texto: `Entendido. Voy a procesar la acción de ${content.accion} para ${content.producto}.`
        });
      }
      if (!groqRes.ok) {
        const detalle = await groqRes.text().catch(() => "");
        console.error("Groq respondió con error:", groqRes.status, detalle.slice(0, 300));
      }
    } catch (e) {
      console.error("Groq API Error:", e);
    }
  }

  // 2. FALLBACK: PROCESAMIENTO INTERNO Y LOCAL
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

  if (ultimoMensaje.includes("pendientes") || ultimoMensaje.includes("qué hacer") || ultimoMensaje.includes("resumen")) {
    const respuesta = `Acá tenés el resumen de hoy: ${pedidos} pedidos web pendientes, ${bajoStock} productos con stock bajo, ${propuestas} propuestas de compra, ${ofertasVencidas} ofertas vencidas y ${negativos} productos con stock negativo.`;
    return NextResponse.json({ texto: respuesta });
  }

  if (ultimoMensaje.includes("stock") || ultimoMensaje.includes("bajo")) {
    return NextResponse.json({ texto: `Actualmente hay ${bajoStock} productos que alcanzaron o bajaron su stock mínimo. Podés revisarlos en la sección de Productos.` });
  }

  if (ultimoMensaje.includes("buscar") || ultimoMensaje.includes("producto")) {
    return NextResponse.json({ texto: "Para buscar un producto o realizar una acción operativa (vender, ingresar mercadería), utilizá el micrófono del asistente de voz para ejecutar el comando directo." });
  }

  return NextResponse.json({
    texto: "Soy el asistente interno. Para ejecutar acciones como 'Vendí X producto' o 'Ingresaron X cantidad', utilizá la función de voz. Para consultas de estado, preguntame por los 'pendientes' o el 'stock'."
  });
}
