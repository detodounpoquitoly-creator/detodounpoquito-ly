// Lector de listas de precios (/api/admin/listas/leer): motivo real del 400, PDF con contraseña, basura y
// respaldo con Gemini. Sin base ni red: la sesión y fetch se simulan.
import { pathToFileURL } from "node:url";
import * as nodeModule from "node:module";
import assert from "node:assert/strict";
import { REPO, caso, informar } from "./apoyo.mts";

const STUBS: Record<string, string> = {
  "@/lib/supabase/server": `${REPO}/tests/stubs/supabase-server.mts`,
};
// Este hook corre antes que resolver-next y redirige la sesión al stub.
type Resolve = (spec: string, ctx: unknown, next: Resolve) => { url: string; format?: string | null; shortCircuit?: boolean };
(nodeModule as unknown as { registerHooks: (h: { resolve: Resolve }) => void }).registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return next(pathToFileURL(STUBS[spec]).href, ctx, next);
    return next(spec, ctx, next);
  },
});

const { NextRequest } = await import("next/server.js");
const leer: typeof import("../app/api/admin/listas/leer/route") = await import(pathToFileURL(`${REPO}/app/api/admin/listas/leer/route.ts`).href);

type G = typeof globalThis & { sesionPrueba?: unknown };
const admin = { user: { email: "ly@x.com" }, rol: "administrador", sb: null, nombre: "Ly" };
const sinSesion = { user: null, rol: null, sb: null, nombre: null };
const fetchOriginal = globalThis.fetch;
const VARS = ["ANTHROPIC_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];

function conSesion<T>(sesion: unknown, fn: () => Promise<T>): Promise<T> {
  (globalThis as G).sesionPrueba = sesion;
  return fn().finally(() => { delete (globalThis as G).sesionPrueba; });
}
function conEntorno<T>(env: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  for (const v of VARS) delete process.env[v];
  Object.assign(process.env, env);
  return fn().finally(() => { for (const v of VARS) delete process.env[v]; });
}
// Fetch simulado: la respuesta depende de la URL (Anthropic o Gemini) y del cuerpo enviado.
function conFetch<T>(responder: (url: string, cuerpo: Record<string, unknown>) => Response, fn: () => Promise<T>): Promise<T> {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    return responder(String(url), cuerpo as Record<string, unknown>);
  }) as typeof fetch;
  return fn().finally(() => { globalThis.fetch = fetchOriginal; });
}
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
const ANTHROPIC = { ANTHROPIC_API_KEY: "clave-de-prueba" };
// Con respaldo configurado: la Edge Function `leer-documento` de Supabase (que sí tiene la clave de Gemini).
const CON_RESPALDO = {
  ...ANTHROPIC,
  NEXT_PUBLIC_SUPABASE_URL: "https://proyecto.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-de-prueba",
};
const errorAnthropic = (mensaje: string, status = 400) => json({ type: "error", error: { type: "invalid_request_error", message: mensaje } }, status);
// Respuesta de Anthropic con la lectura pedida (objeto o texto crudo).
const leidaPorAnthropic = (lectura: unknown) =>
  json({ content: [{ type: "text", text: typeof lectura === "string" ? lectura : JSON.stringify(lectura) }] });
// Respuesta de la Edge Function: ya viene el texto del JSON.
const leidaPorGemini = (lectura: unknown) =>
  json({ texto: typeof lectura === "string" ? lectura : JSON.stringify(lectura), modelo: "gemini-3.8-flash" });

const BUENA = {
  es_lista: true, fecha_lista: "2026-11-30", calidad: "buena", precios_con_iva: false,
  items: [{ codigo: "A1", descripcion: "Alimento perro 15 kg", precio: 12345.6 }],
};

function pdfDe(extra = "") {
  return new File([`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n${extra}\ntrailer << /Root 1 0 R >>\n%%EOF`], "lista.pdf", { type: "application/pdf" });
}
function post(f: File) {
  const fd = new FormData();
  fd.append("archivo", f);
  return new NextRequest("http://localhost/api/admin/listas/leer", { method: "POST", body: fd });
}
async function pedir(f: File) {
  const res = await leer.POST(post(f));
  return { res, cuerpo: await res.json() as Record<string, unknown> };
}

await caso("lector: sin sesión responde 401", () => conSesion(sinSesion, async () => {
  const { res, cuerpo } = await pedir(pdfDe());
  assert.equal(res.status, 401);
  assert.deepEqual(cuerpo, { error: "No autenticado" });
}));

await caso("lector: sin ANTHROPIC_API_KEY responde 503", () => conEntorno({}, () => conSesion(admin, async () => {
  const { res, cuerpo } = await pedir(pdfDe());
  assert.equal(res.status, 503, `status ${res.status}`);
  assert.match(String(cuerpo.error), /ANTHROPIC_API_KEY/);
})));

await caso("lector: formato no admitido responde 415", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res } = await pedir(new File(["a;b"], "lista.csv", { type: "text/csv" }));
  assert.equal(res.status, 415);
})));

await caso("lector: PDF que no es PDF avisa en vez de mandarlo al modelo", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res, cuerpo } = await pedir(new File(["no soy un pdf"], "lista.pdf", { type: "application/pdf" }));
  assert.equal(res.status, 415);
  assert.match(String(cuerpo.error), /no parece un PDF válido/);
})));

await caso("lector: PDF con contraseña se explica (no es un 400 mudo)", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res, cuerpo } = await pedir(pdfDe("/Encrypt 5 0 R"));
  assert.equal(res.status, 422);
  assert.match(String(cuerpo.error), /contraseña/);
})));

await caso("lector: el 400 de Anthropic muestra el mensaje real", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res, cuerpo } = await conFetch(() => errorAnthropic("Could not process PDF"), async () => pedir(pdfDe()));
  assert.equal(res.status, 502, `status ${res.status}`);
  assert.equal(cuerpo.error, "El lector respondió 400: Could not process PDF");
})));

await caso("lector: lee con Gemini sin tocar Anthropic", () => conEntorno(CON_RESPALDO, () => conSesion(admin, async () => {
  const urls: string[] = [];
  const { res, cuerpo } = await conFetch((url) => {
    urls.push(url);
    return leidaPorGemini(BUENA);
  }, async () => pedir(pdfDe()));
  assert.equal(res.status, 200, `status ${res.status}`);
  assert.equal(cuerpo.lector, "gemini");
  assert.equal(cuerpo.texto, "Alimento perro 15 kg;12345.6;A1");
  assert.ok(urls[0].endsWith("/functions/v1/leer-documento"), `urls: ${urls.join(" ")}`);
  assert.equal(urls.filter((u) => u.includes("anthropic")).length, 0, `urls: ${urls.join(" ")}`);
})));

await caso("lector: si Gemini se apaga (546) se reintenta y sale bien", () => conEntorno(CON_RESPALDO, () => conSesion(admin, async () => {
  let llamadas = 0;
  const { res, cuerpo } = await conFetch(() => {
    llamadas++;
    return llamadas === 1
      ? json({ error: "Function failed due to not having enough compute resources (please check logs)" }, 546)
      : leidaPorGemini(BUENA);
  }, async () => pedir(pdfDe()));
  assert.equal(res.status, 200, `status ${res.status}`);
  assert.equal(llamadas, 2, `llamadas: ${llamadas}`);
  assert.equal(cuerpo.lector, "gemini");
})));

await caso("lector: si Gemini falla, Anthropic lee igual (respaldo)", () => conEntorno(CON_RESPALDO, () => conSesion(admin, async () => {
  const { res, cuerpo } = await conFetch((url) => (url.includes("anthropic")
    ? leidaPorAnthropic(BUENA)
    : json({ error: "Gemini 3.8-flash 429: quota" }, 502)), async () => pedir(pdfDe()));
  assert.equal(res.status, 200, `status ${res.status}`);
  assert.equal(cuerpo.lector, "anthropic");
})));

await caso("lector: si fallan los dos, el mensaje dice por qué", () => conEntorno(CON_RESPALDO, () => conSesion(admin, async () => {
  const { res, cuerpo } = await conFetch((url) => (url.includes("anthropic")
    ? errorAnthropic("Your credit balance is too low to access the Anthropic API")
    : json({ error: "Gemini 3.8-flash 429: quota" }, 502)), async () => pedir(pdfDe()));
  assert.equal(res.status, 502);
  assert.match(String(cuerpo.error), /Gemini respondió 502/);
  assert.match(String(cuerpo.error), /El lector respondió 400: Your credit balance is too low/);
})));

await caso("lector: si el modelo rechaza max_tokens se reintenta con 4096", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  let llamadas = 0;
  const { res } = await conFetch(() => {
    llamadas++;
    return llamadas === 1 ? errorAnthropic("max_tokens: 16000 is greater than the maximum") : leidaPorAnthropic(BUENA);
  }, async () => pedir(pdfDe()));
  assert.equal(res.status, 200);
  assert.equal(llamadas, 2, `llamadas: ${llamadas}`);
})));

await caso("lector: renglones sin texto no abren el cargador", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const basura = { es_lista: true, fecha_lista: "2026-11-30", calidad: "buena", items: [{ descripcion: "%PDF-1.4 0 obj", precio: 10 }, { descripcion: "8J+UkQ==", precio: 20 }] };
  const { res, cuerpo } = await conFetch(() => leidaPorAnthropic(basura), async () => pedir(pdfDe()));
  assert.equal(res.status, 422);
  assert.equal(cuerpo.rechazar, true);
  assert.match(String(cuerpo.motivo), /no se lee como lista/);
})));

await caso("lector: respuesta que no es JSON responde 422", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res, cuerpo } = await conFetch(() => leidaPorAnthropic("no puedo leer esto"), async () => pedir(pdfDe()));
  assert.equal(res.status, 422);
  assert.match(String(cuerpo.error), /no tiene renglones legibles/);
})));

await caso("lector: lista buena devuelve descripcion;precio;codigo", () => conEntorno(ANTHROPIC, () => conSesion(admin, async () => {
  const { res, cuerpo } = await conFetch(() => leidaPorAnthropic(BUENA), async () => pedir(pdfDe()));
  assert.equal(res.status, 200);
  assert.equal(cuerpo.filas, 1);
  assert.equal(cuerpo.texto, "Alimento perro 15 kg;12345.6;A1");
  assert.equal(cuerpo.fecha_lista, "2026-11-30");
  assert.equal(cuerpo.lector, "anthropic");
})));

informar();
