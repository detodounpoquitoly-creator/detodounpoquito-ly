import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { TIPOS_ACCION } from "@/lib/asistente";

// Convierte lo que el administrador escribe, dicta o fotografía en una propuesta de comando
// (frase + acción + tipo + parámetros). No guarda nada: el administrador la revisa y confirma.
const MAX_IMAGEN = 4 * 1024 * 1024;
const MAX_TEXTO = 2000;
const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp"];

const TIPOS = TIPOS_ACCION.map((t) => t.k);
const SYSTEM =
  "Sos el asistente de entrenamiento de un Pet Shop. El administrador te cuenta con sus palabras (y a veces con una imagen) qué tiene que aprender el asistente. " +
  "Devolvé SOLO un JSON válido: " +
  '{"frase": "frase corta que el usuario diría para disparar esto, en minúsculas", "accion": "descripción clara en español rioplatense de lo que debe hacer el asistente", ' +
  `"accion_tipo": uno de ${JSON.stringify(TIPOS)} o null si no corresponde ninguno, "parametros": objeto con los datos concretos (producto, cantidad, etc.; {} si no hay)}. ` +
  "Si hay imagen, describí lo que se ve (producto, marca, etiqueta, texto legible) y usalo en la acción y los parámetros. No inventes datos que no estén en el texto o la imagen.";

type Propuesta = { frase: string; accion: string; accion_tipo: string | null; parametros: Record<string, unknown> };

function normalizarPropuesta(raw: string): Propuesta {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`la IA no devolvió JSON válido (respuesta: "${raw.slice(0, 150)}")`);
  const j = JSON.parse(m[0]) as Partial<Propuesta>;
  const frase = String(j.frase ?? "").trim();
  if (!frase) throw new Error("la IA no pudo armar una frase");
  const tipo = typeof j.accion_tipo === "string" && TIPOS.includes(j.accion_tipo) ? j.accion_tipo : null;
  const p = j.parametros;
  const parametros = p && typeof p === "object" && !Array.isArray(p) ? p : {};
  return { frase, accion: String(j.accion ?? "").trim(), accion_tipo: tipo, parametros };
}

async function consultar(url: string, key: string, modelo: string, content: unknown): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content }],
      temperature: 0.1,
    }),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content ?? "");
}

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador puede entrenar al asistente." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const texto = String(form?.get("texto") ?? "").trim().slice(0, MAX_TEXTO);
  const imagen = form?.get("imagen");
  const hayImagen = imagen instanceof Blob && imagen.size > 0;
  if (!texto && !hayImagen) return NextResponse.json({ error: "Escribí, dictá o subí una imagen." }, { status: 400 });
  if (hayImagen && !TIPOS_IMAGEN.includes(imagen.type)) return NextResponse.json({ error: "La imagen tiene que ser JPG, PNG o WebP." }, { status: 400 });
  if (hayImagen && imagen.size > MAX_IMAGEN) return NextResponse.json({ error: "La imagen pesa más de 4 MB." }, { status: 413 });

  try {
    let raw: string;
    if (hayImagen) {
      const key = process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) throw new Error("Falta ANTHROPIC_API_KEY en el servidor (se necesita para leer imágenes).");
      const b64 = Buffer.from(await imagen.arrayBuffer()).toString("base64");
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
          max_tokens: 1500,
          system: SYSTEM,
          messages: [{ role: "user", content: [
            { type: "image", source: { type: "base64", media_type: imagen.type, data: b64 } },
            { type: "text", text: (texto || "Mirá la imagen y proponé qué tiene que aprender el asistente.") + "\n\nRespondé SOLO el JSON, sin texto antes ni después." },
          ] }],
        }),
      });
      if (!res.ok) throw new Error(`api.anthropic.com respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const bloques: { type?: string; text?: string }[] = (await res.json())?.content ?? [];
      raw = bloques.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n");
    } else {
      const key = process.env.GROQ_API_KEY?.trim() || process.env.Grock_API_Key?.trim();
      if (!key) throw new Error("Falta GROQ_API_KEY en el servidor.");
      raw = await consultar("https://api.groq.com/openai/v1/chat/completions", key, process.env.GROQ_MODEL || "openai/gpt-oss-20b", texto);
    }
    return NextResponse.json({ propuesta: normalizarPropuesta(raw) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Entrenar: fallo de IA:", msg.slice(0, 300));
    return NextResponse.json({ error: `No se pudo interpretar: ${msg}` }, { status: 502 });
  }
}
