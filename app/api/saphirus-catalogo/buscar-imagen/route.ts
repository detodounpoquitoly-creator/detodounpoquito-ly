import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

export const maxDuration = 120;

const MODELO = process.env.ANTHROPIC_COMPROBANTES_MODEL || "claude-sonnet-5-5";
const TIPOS: Record<string, string> = { "image/jpeg": "image/jpeg", "image/png": "image/png", "image/webp": "image/webp" };
const PROMPT = `Sos el lector de etiquetas y fotos de productos de una forrajería. Recibís UNA imagen y devolvés SOLO un JSON:
{"producto":"string o null","aroma":"string o null","marca":"string o null","ean":"string o null","sku":"string o null","texto":"todo el texto legible de la imagen"}
Reglas: no inventes datos. Si no podés leer algo, poné null. EAN y SKU son códigos numéricos o alfanuméricos; separalos del texto. "texto" debe contener todo lo que se vea, para buscar.`;

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en el servidor." }, { status: 503 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("archivo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta la imagen" }, { status: 400 });
  if (!TIPOS[file.type]) return NextResponse.json({ error: "Usá JPG, PNG o WebP" }, { status: 415 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "La imagen supera 10 MB" }, { status: 413 });

  const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 4000,
      system: PROMPT,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: TIPOS[file.type], data: b64 } },
        { type: "text", text: "Leé la etiqueta y devolvé el JSON." },
      ] }],
    }),
  });
  if (!res.ok) return NextResponse.json({ error: `El lector respondió ${res.status}` }, { status: 502 });
  const cuerpo = await res.json() as { content?: { type: string; text?: string }[] };
  const texto = (cuerpo.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
  let datos: Record<string, string | null>;
  try {
    datos = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1));
  } catch {
    return NextResponse.json({ error: "No se pudo interpretar la imagen" }, { status: 422 });
  }
  return NextResponse.json({
    ok: true,
    producto: datos.producto || null,
    aroma: datos.aroma || null,
    marca: datos.marca || null,
    ean: datos.ean || null,
    sku: datos.sku || null,
    texto: datos.texto || [datos.producto, datos.aroma, datos.marca, datos.ean, datos.sku].filter(Boolean).join(" "),
  });
}
