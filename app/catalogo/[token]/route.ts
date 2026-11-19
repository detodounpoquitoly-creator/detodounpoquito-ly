import { htmlCatalogo } from "@/lib/catalogo-html";

// La página online del catálogo usa EXACTAMENTE el mismo diseño y código que el
// HTML que se descarga para compartir: un solo catálogo, siempre actualizado,
// con los datos en vivo de /api/catalogo/[token].
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const origin = new URL(req.url).origin;
  const html = htmlCatalogo({ token, api: origin, logo: `${origin}/logo.png` });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
