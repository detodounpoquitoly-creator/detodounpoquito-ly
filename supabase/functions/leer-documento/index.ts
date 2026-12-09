// Lector de respaldo con Gemini. El Tablero (Worker) llama acá cuando Anthropic rechaza un archivo
// (típicamente un PDF que no puede procesar). El prompt lo manda el Tablero (una sola fuente:
// app/api/admin/listas/leer/route.ts), así la función también sirve para las listas del artefacto LISTAS.
// Autorización: el gateway exige un JWT del proyecto (verify_jwt) y acá se exige que sea el service role:
// la clave anon es pública y no debe poder gastar cuota de Gemini.
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODELOS = ["gemini-3.8-flash", "gemini-flash-latest"];

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const detalle = (txt: string) => txt.replace(/\s+/g, " ").slice(0, 300);

// La firma del JWT ya la validó el gateway; acá alcanza con leer el rol del payload.
function esServiceRole(encabezado: string | null): boolean {
  const token = (encabezado ?? "").replace(/^Bearer\s+/i, "").trim();
  const partes = token.split(".");
  if (partes.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(partes[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload?.role === "service_role";
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  if (!esServiceRole(req.headers.get("authorization"))) return json({ error: "no autorizado" }, 401);
  if (!GEMINI_KEY) return json({ error: "GEMINI_API_KEY no configurada en Supabase secrets" }, 500);

  const { base64, mime, system } = await req.json().catch(() => ({} as Record<string, unknown>));
  if (!base64 || !system) return json({ error: "faltan base64/system" }, 400);
  const tipo = typeof mime === "string" && mime ? mime : "application/pdf";

  let ultimo = "";
  for (const modelo of MODELOS) {
    const moderno = /2\.5|3\.|latest/.test(modelo);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: tipo, data: base64 } }, { text: "Leé el documento y devolvé el JSON." }] }],
        generationConfig: {
          temperature: 0, maxOutputTokens: 16000, responseMimeType: "application/json",
          ...(moderno ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
    });

    if (r.ok) {
      const d = await r.json();
      const partes = d.candidates?.[0]?.content?.parts ?? [];
      const texto = partes.map((p: { text?: string }) => p.text ?? "").join("");
      if (texto) return json({ texto, modelo });
      ultimo = `Gemini ${modelo}: sin texto`;
      continue;
    }

    const txt = detalle(await r.text().catch(() => ""));
    ultimo = `Gemini ${modelo} ${r.status}${txt ? `: ${txt}` : ""}`;
    console.error(ultimo);
    // 400/404 = modelo retirado o sin acceso: se prueba el siguiente de la lista.
    if (r.status !== 400 && r.status !== 404) return json({ error: ultimo }, 502);
  }
  return json({ error: ultimo || "Gemini no devolvió texto" }, 502);
});
