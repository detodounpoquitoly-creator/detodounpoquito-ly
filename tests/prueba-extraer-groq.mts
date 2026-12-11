// Lector de comprobantes (/api/admin/comprobantes/[id]/extraer): cadena Groq (texto/visión) →
// Gemini → Anthropic. Sin base ni red: sesión, storage y fetch simulados.
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar, clienteFalso, type Llamada } from "./apoyo.mts";

const STUBS: Record<string, string> = {
  "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts`,
  "@/lib/supabase/admin": `${REPO}/tests/stubs/supabase-admin-storage.mts`,
};
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const extraer: { POST: (a: unknown, b: unknown) => Promise<Response> } =
  await import(pathToFileURL(`${REPO}/app/api/admin/comprobantes/[id]/extraer/route.ts`).href);

type G = typeof globalThis & { sesionPrueba?: unknown; archivoPrueba?: unknown };
const VARS = ["GROQ_API_KEY", "Grock_API_Key", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const fetchOriginal = globalThis.fetch;

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
const GROQ = { GROQ_API_KEY: "gsk_test" };
const CON_EDGE = { NEXT_PUBLIC_SUPABASE_URL: "https://proyecto.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-role-de-prueba" };
const ANTHROPIC = { ANTHROPIC_API_KEY: "clave-de-prueba" };

const LECTURA = {
  tipo_documento: "comprobante", tipo_comprobante: "FACTURA_A", numero: "0002-00073507", fecha: "2026-12-01",
  proveedor: { razon_social: "Dab S.R.L.", cuit: "30700011229" },
  subtotal: 1000, iva: 210, percepciones: 0, retencion: 0, total: 1210,
  items: [{ codigo: "A1", descripcion: "Premium Perro x 20 kg", cantidad: 2, precio_unitario: 500, descuento_pct: 0, importe: 1000 }],
  calidad: "buena", observaciones: null,
};

function sesionCon(path: string) {
  const { sb, log } = clienteFalso((l: Llamada) => {
    if (l.nombre === "comprobantes_compra" && l.op === "select") {
      return { data: { id_comprobante: 849, estado: "BORRADOR", imagen_path: path, id_proveedor: 11 }, error: null };
    }
    if (l.nombre === "proveedores") return { data: { razon_social: "Dab S.R.L.", cuit: "30700011229" }, error: null };
    if (l.nombre === "regla_impacto_proveedor") return { data: null, error: null };
    if (l.nombre === "alias_producto_proveedor") return { data: [], error: null };
    return { data: null, error: null };
  });
  return { user: { email: "ly@x.com" }, rol: "administrador", sb, nombre: "Ly", log };
}

// PDF mínimo válido (xref calculada) con o sin texto en la página.
function pdfDe(texto: string | null) {
  const stream = texto
    ? `BT /F1 18 Tf 50 750 Td (${texto}) Tj ET`
    : " ";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >> stream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

const foto = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: "image/jpeg" });

type Responder = (url: string, cuerpo: Record<string, unknown>) => Response;
const groqOk = () => json({ choices: [{ message: { content: JSON.stringify(LECTURA) } }] });
const groqErr = (status = 429) => json({ error: { message: "rate limit exceeded" } }, status);
const geminiOk = () => json({ texto: JSON.stringify(LECTURA), modelo: "gemini-3.8-flash" });
const geminiErr = () => json({ error: "Gemini 3.8-flash 429: quota" }, 502);
const anthropicOk = () => json({ content: [{ type: "text", text: JSON.stringify(LECTURA) }] });
const anthropicErr = () => json({ error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API" } }, 400);

async function ejecutar(opts: {
  env: Record<string, string>; path: string; archivo: Blob;
  responder: Responder; conSesion?: boolean;
}) {
  for (const v of VARS) delete process.env[v];
  Object.assign(process.env, opts.env);
  const urls: string[] = [];
  const cuerpos: Record<string, unknown>[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    urls.push(String(url));
    cuerpos.push(cuerpo as Record<string, unknown>);
    return opts.responder(String(url), cuerpo as Record<string, unknown>);
  }) as typeof fetch;
  const sesion = sesionCon(opts.path);
  (globalThis as G).sesionPrueba = opts.conSesion === false
    ? { user: null, rol: null, sb: null, nombre: null }
    : { user: sesion.user, rol: sesion.rol, sb: sesion.sb, nombre: sesion.nombre };
  (globalThis as G).archivoPrueba = opts.archivo;
  try {
    const res = await extraer.POST(null, { params: Promise.resolve({ id: "849" }) });
    const cuerpo = await res.json() as Record<string, unknown>;
    return { res, cuerpo, urls, cuerpos, log: sesion.log };
  } finally {
    globalThis.fetch = fetchOriginal;
    delete (globalThis as G).sesionPrueba;
    delete (globalThis as G).archivoPrueba;
    for (const v of VARS) delete process.env[v];
  }
}

await caso("extraer: sin sesión responde 401", async () => {
  const { res } = await ejecutar({ env: GROQ, path: "x.pdf", archivo: pdfDe("hola"), responder: () => groqOk(), conSesion: false });
  assert.equal(res.status, 401);
});

await caso("extraer: sin ningún lector configurado responde 503", async () => {
  const { res, cuerpo } = await ejecutar({ env: {}, path: "x.pdf", archivo: pdfDe("hola"), responder: () => groqOk() });
  assert.equal(res.status, 503, `status ${res.status}`);
  assert.match(String(cuerpo.error), /GROQ_API_KEY.*Gemini.*ANTHROPIC_API_KEY/g);
});

await caso("extraer: PDF con texto lo lee Groq texto y no toca visión ni otros", async () => {
  const { res, cuerpo, urls, cuerpos } = await ejecutar({
    env: GROQ, path: "x.pdf",
    archivo: pdfDe("FACTURA ARGENTINA TEXTO DE PRUEBA PARA GROQ TOTAL 1210"),
    responder: () => groqOk(),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "groq texto");
  assert.equal(cuerpo.total, 1210);
  assert.equal(cuerpo.renglones, 1);
  assert.equal(urls.length, 1);
  assert.ok(urls[0].includes("api.groq.com"), urls.join(" "));
  const msgs = (cuerpos[0].messages ?? []) as { content: unknown }[];
  assert.match(String(msgs[1].content), /FACTURA ARGENTINA TEXTO/);
  assert.equal((cuerpos[0] as { response_format?: { type?: string } }).response_format?.type, "json_object");
});

await caso("extraer: Groq texto incompleto (suma ≠ subtotal) no se acepta y lee Gemini", async () => {
  const incompleta = { ...LECTURA, tipo_documento: "factura", items: [{ codigo: "A1", descripcion: "Premium Perro x 20 kg", cantidad: 1, precio_unitario: 500, descuento_pct: 0, importe: 500 }] };
  const { res, cuerpo } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE }, path: "x.pdf",
    archivo: pdfDe("FACTURA ARGENTINA TEXTO DE PRUEBA PARA GROQ TOTAL 1210"),
    responder: (url) => (url.includes("groq")
      ? json({ choices: [{ message: { content: JSON.stringify(incompleta) } }] })
      : geminiOk()),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "gemini");
  assert.equal(cuerpo.renglones, 1);
});

await caso("extraer: PDF escaneado (sin texto) salta Groq y lee Gemini", async () => {
  const { res, cuerpo, urls } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE }, path: "x.pdf", archivo: pdfDe(null),
    responder: (url) => (url.includes("leer-documento") ? geminiOk() : groqOk()),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "gemini");
  assert.equal(urls.filter((u) => u.includes("groq")).length, 0, urls.join(" "));
  assert.ok(urls.some((u) => u.endsWith("/functions/v1/leer-documento")));
});

await caso("extraer: imagen la lee Groq visión", async () => {
  const { res, cuerpo, urls, cuerpos } = await ejecutar({
    env: GROQ, path: "x.jpg", archivo: foto(), responder: () => groqOk(),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "groq visión");
  const msgs = (cuerpos[0].messages ?? []) as { content: unknown }[];
  const partes = msgs[1].content as { type: string; image_url?: { url: string } }[];
  const img = partes.find((p) => p.type === "image_url");
  assert.ok(img?.image_url?.url.startsWith("data:image/jpeg;base64,"), JSON.stringify(partes).slice(0, 200));
  assert.equal(urls.filter((u) => u.includes("anthropic") || u.includes("googleapis")).length, 0);
});

await caso("extraer: si Groq visión falla (429), sigue Gemini", async () => {
  const { res, cuerpo, urls } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE }, path: "x.jpg", archivo: foto(),
    responder: (url) => (url.includes("groq") ? groqErr() : geminiOk()),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "gemini");
  assert.ok(urls[0].includes("groq"));
  assert.equal(urls.filter((u) => u.includes("groq")).length, 1, urls.join(" "));
  assert.ok(urls[urls.length - 1].endsWith("/functions/v1/leer-documento"));
});

await caso("extraer: modelo de visión retirado (404 de Groq) → 502 con el motivo del modelo", async () => {
  const { res, cuerpo, urls } = await ejecutar({
    env: GROQ, path: "x.jpg", archivo: foto(),
    responder: () => json({ error: { message: "The model does not exist or you do not have access to it" } }, 404),
  });
  assert.equal(res.status, 502, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.match(String(cuerpo.error), /Groq visión \(qwen\/qwen3\.8-27b\) respondió 404/);
  assert.equal(urls.filter((u) => u.includes("groq")).length, 1, urls.join(" "));
});

await caso("extraer: si Groq y Gemini fallan, lee Anthropic", async () => {
  const { res, cuerpo } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE, ...ANTHROPIC }, path: "x.jpg", archivo: foto(),
    responder: (url) => (url.includes("groq") ? groqErr() : url.includes("leer-documento") ? geminiErr() : anthropicOk()),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "anthropic");
});

await caso("extraer: si los tres fallan, el mensaje trae los tres motivos", async () => {
  const { res, cuerpo } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE, ...ANTHROPIC }, path: "x.jpg", archivo: foto(),
    responder: (url) => (url.includes("groq") ? groqErr() : url.includes("leer-documento") ? geminiErr() : anthropicErr()),
  });
  assert.equal(res.status, 502, `status ${res.status}`);
  assert.match(String(cuerpo.error), /groq visión: Groq visión \([^)]+\) respondió 429/);
  assert.match(String(cuerpo.error), /gemini: Gemini respondió 502/);
  assert.match(String(cuerpo.error), /anthropic: Anthropic respondió 400: Your credit balance is too low/);
});

await caso("extraer: Groq sin JSON válido pasa al siguiente", async () => {
  const { res, cuerpo } = await ejecutar({
    env: { ...GROQ, ...CON_EDGE }, path: "x.jpg", archivo: foto(),
    responder: (url) => (url.includes("groq")
      ? json({ choices: [{ message: { content: "no puedo leer esto" } }] })
      : geminiOk()),
  });
  assert.equal(res.status, 200, `status ${res.status}: ${JSON.stringify(cuerpo)}`);
  assert.equal(cuerpo.lector, "gemini");
});

await caso("extraer: PDF que no es PDF responde 415 sin llamar modelos", async () => {
  const { res, urls } = await ejecutar({
    env: GROQ, path: "x.pdf", archivo: new Blob(["no soy un pdf"], { type: "application/pdf" }),
    responder: () => groqOk(),
  });
  assert.equal(res.status, 415);
  assert.equal(urls.length, 0);
});

informar();
