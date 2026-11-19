import { createHmac, timingSafeEqual } from "node:crypto";

// Valida el header x-signature de Mercado Pago (ver app/api/mp/webhook/route.ts).
// Manifest firmado: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" con HMAC-SHA256 y el secreto del webhook.
export function firmaValida(secreto: string, headers: Headers, dataId: string): boolean {
  const firma = headers.get("x-signature");
  const requestId = headers.get("x-request-id") ?? "";
  if (!firma) return false;
  let ts = "";
  let v1 = "";
  for (const parte of firma.split(",")) {
    const [k, v] = parte.split("=").map((s) => s.trim());
    if (k === "ts") ts = v ?? "";
    if (k === "v1") v1 = v ?? "";
  }
  if (!ts || !v1) return false;
  // MP pide el id en minúsculas si es alfanumérico.
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const esperado = createHmac("sha256", secreto).update(manifest).digest("hex");
  const a = Buffer.from(esperado);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
