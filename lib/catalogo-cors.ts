// El catálogo es un archivo HTML suelto (origen file://): la API pública necesita CORS abierto.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-device",
  "Cache-Control": "no-store",
};
export const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });
export const opciones = () => new Response(null, { status: 204, headers: CORS });
