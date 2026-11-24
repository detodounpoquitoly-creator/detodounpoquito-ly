import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Lee una lista de precios (foto o PDF) y devuelve su texto "descripcion;precio;codigo" para el cargador de listas.
// No escribe nada: la simulación y el "Aplicar" siguen siendo del cargador existente.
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

  const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const bloque = media === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: media, data: b64 } }
    : { type: "image", source: { type: "base64", media_type: media, data: b64 } };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 16000, system: PROMPT, messages: [{ role: "user", content: [bloque, { type: "text", text: "Leé la lista y devolvé el JSON." }] }] }),
  });
  if (!res.ok) return NextResponse.json({ error: `El lector respondió ${res.status}` }, { status: 502 });
  const cuerpo = await res.json() as { content?: { type: string; text?: string }[]; stop_reason?: string };
  const texto = (cuerpo.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
  let lec: { es_lista?: boolean; fecha_lista?: string | null; calidad?: string; precios_con_iva?: boolean | null; items?: { codigo?: string | null; descripcion?: string; precio?: number }[]; observaciones?: string | null };
  try { lec = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1)); }
  catch { return NextResponse.json({ error: cuerpo.stop_reason === "max_tokens" ? "La lista es demasiado larga para leerla de una vez: partila por páginas." : "No se pudo interpretar la lista" }, { status: 422 }); }
  if (lec.es_lista === false) return NextResponse.json({ error: "El documento no parece una lista de precios." }, { status: 422 });

  const filas = (lec.items ?? []).filter((i) => i.descripcion && Number(i.precio) > 0);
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
  return NextResponse.json({ ok: true, filas: filas.length, texto: csv, fecha_lista: fecha, calidad: lec.calidad ?? null, precios_con_iva: lec.precios_con_iva ?? null, observaciones: lec.observaciones ?? null });
}
