// Camino de error de lectura de Drive (lib/google-drive.ts). Sin red: fetch simulado.
import { pathToFileURL } from "node:url";
import { generateKeyPairSync } from "node:crypto";
import assert from "node:assert/strict";
import { REPO, caso, informar } from "./apoyo.mts";

const mod: typeof import("../lib/google-drive") = await import(pathToFileURL(`${REPO}/lib/google-drive.ts`).href);
const { listarCarpeta } = mod;

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const credencialValida = JSON.stringify({ client_email: "bot@proyecto.iam.gserviceaccount.com", private_key: pem });

const VARS = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN", "GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SERVICE_ACCOUNT"];
const fetchOriginal = globalThis.fetch;

// Ejecuta fn con variables de entorno dadas y un fetch que responde según la URL.
async function conEntorno(env: Record<string, string>, respuesta: (url: string) => Response, fn: () => Promise<void>) {
  for (const v of VARS) delete process.env[v];
  Object.assign(process.env, env);
  globalThis.fetch = (async (url: string | URL | Request) => respuesta(String(url))) as typeof fetch;
  try { await fn(); } finally {
    globalThis.fetch = fetchOriginal;
    for (const v of VARS) delete process.env[v];
  }
}
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
const OAUTH = { GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "sec", GOOGLE_OAUTH_REFRESH_TOKEN: "ref" };

async function falla(p: Promise<unknown>, patron: RegExp) {
  await assert.rejects(p, (e: Error) => { assert.match(e.message, patron); return true; });
}

await caso("OAuth: Google rechaza el refresh token", () => conEntorno(OAUTH, () => json({ error: "invalid_grant" }, 400),
  () => falla(listarCarpeta("Comprobantes Recibidos"), /rechazó el token OAuth \(400\)/)));

await caso("OAuth: respuesta sin access_token se trata como rechazo", () => conEntorno(OAUTH, () => json({}, 200),
  () => falla(listarCarpeta("X"), /rechazó el token OAuth \(200\)/)));

await caso("sin ninguna credencial: mensaje de configuración", () => conEntorno({}, () => json({}),
  () => falla(listarCarpeta("X"), /Falta la credencial de Google/)));

await caso("cuenta de servicio con JSON inválido", () => conEntorno({ GOOGLE_SERVICE_ACCOUNT_JSON: "{no json" }, () => json({}),
  () => falla(listarCarpeta("X"), /no es JSON válido/)));

await caso("cuenta de servicio sin private_key", () => conEntorno({ GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "a@b" }) }, () => json({}),
  () => falla(listarCarpeta("X"), /no tiene client_email o private_key/)));

await caso("cuenta de servicio: Google rechaza el JWT", () => conEntorno({ GOOGLE_SERVICE_ACCOUNT_JSON: credencialValida }, () => json({ error: "invalid_grant" }, 401),
  () => falla(listarCarpeta("X"), /rechazó la cuenta de servicio \(401\)/)));

await caso("carpeta inexistente o no compartida con la cuenta", () => conEntorno({ GOOGLE_SERVICE_ACCOUNT_JSON: credencialValida }, (url) =>
  url.includes("oauth2") ? json({ access_token: "t" }) : json({ files: [] }),
  () => falla(listarCarpeta("Comprobantes Recibidos"), /No encuentro la carpeta "Comprobantes Recibidos"/)));

await caso("Drive responde 403 al listar", () => conEntorno(OAUTH, (url) =>
  url.includes("oauth2") ? json({ access_token: "t" }) : json({ error: "forbidden" }, 403),
  () => falla(listarCarpeta("X"), /Drive \/files respondió 403/)));

await caso("OAuth tiene prioridad sobre la cuenta de servicio", () => {
  const pedidos: string[] = [];
  return conEntorno({ ...OAUTH, GOOGLE_SERVICE_ACCOUNT_JSON: credencialValida }, (url) => {
    pedidos.push(url);
    if (url.includes("oauth2")) return json({ error: "invalid_grant" }, 400);
    return json({ files: [] });
  }, async () => {
    await falla(listarCarpeta("X"), /rechazó el token OAuth/);
    assert.equal(pedidos.length, 1, "no debe intentar la cuenta de servicio");
  });
});

informar();
